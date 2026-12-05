import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import React, {act, createElement as h, StrictMode, memo} from 'react';
import {createRoot, hydrateRoot} from 'react-dom/client';
import {renderToString} from 'react-dom/server';
import {govern} from '@nanostate/core';
import {createGovernor,useNanoState} from '../dist/index.js';

const setup = () => {
  const dom = new JSDOM('<div id="root"></div>', {url:'http://localhost'});
  globalThis.window=dom.window;
  globalThis.document=dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const host=document.getElementById('root');
  const root=createRoot(host);
  return {host,root,close:async()=>{await act(async()=>root.unmount());dom.window.close();delete globalThis.window;delete globalThis.document;delete globalThis.IS_REACT_ACT_ENVIRONMENT;}};
};
const definition=govern('Inventory',({state})=>({
  quantity:state('quantity',0), labels:state('labels',[])
}));

test('each mounted HOC owns independent ports; only consumers of a changed port rerender',async()=>{
  const ui=setup();
  const bridge=createGovernor(definition);
  const instances=[],renders=[0,0];
  const Quantity=memo(function Quantity(){const {quantity}=bridge.useGovernor();renders[0]++;return h('span',null,useNanoState(quantity));});
  const Labels=memo(function Labels(){const {labels}=bridge.useGovernor();renders[1]++;return h('span',null,useNanoState(labels).join(','));});
  const View=()=>{const ports=bridge.useGovernor();React.useEffect(()=>{instances.push(ports);},[ports]);return h('div',null,h(Quantity),h(Labels));};
  const Wrapped=bridge.withGovernor(View);
  try{
    await act(async()=>ui.root.render(h(React.Fragment,null,h(Wrapped),h(Wrapped))));
    assert.equal(instances.length,2);
    assert.notEqual(instances[0].quantity,instances[1].quantity);
    const before=[...renders];
    await act(async()=>instances[0].quantity.set(4,{silent:true}));
    assert.equal(instances[1].quantity.getSnapshot(),0);
    assert.deepEqual(renders,[before[0]+1,before[1]]);
    assert.equal(ui.host.textContent,'40');
  }finally{await ui.close();}
  for(const ports of instances)assert.throws(()=>ports.quantity.getSnapshot(),/disposed/);
});

test('Strict Mode replay keeps mounted ports alive and final unmount disposes them',async()=>{
  const ui=setup();const bridge=createGovernor(definition);let ports;
  const View=()=>{ports=bridge.useGovernor();return h('span',null,useNanoState(ports.quantity));};
  try{
    await act(async()=>ui.root.render(h(StrictMode,null,h(bridge.Provider,null,h(View)))));
    await act(async()=>ports.quantity.set(9,{silent:true}));
    assert.equal(ui.host.textContent,'9');
  }finally{await ui.close();}
  assert.throws(()=>ports.quantity.getSnapshot(),/disposed/);
});

test('nested providers use the nearest instance and restore the outer context',async()=>{
 const ui=setup();const bridge=createGovernor(definition);const ports=[];
 const View=()=>{const p=bridge.useGovernor();React.useEffect(()=>{ports.push(p);},[p]);return h('span',null,useNanoState(p.quantity));};
 try{
  await act(async()=>ui.root.render(h(bridge.Provider,null,h(View),h(bridge.Provider,null,h(View)),h(View))));
  assert.equal(ports[0],ports[2]);assert.notEqual(ports[0],ports[1]);
 }finally{await ui.close();}
});

test('pending values are invisible; explicit emission and final publication preserve notification order',async()=>{
 const ui=setup();let release,started;
 const gate=new Promise(resolve=>{release=resolve;});const ready=new Promise(resolve=>{started=resolve;});
 const factory=govern('Pipeline',({state})=>{
  const input=state('input',0), progress=state('progress',0), output=state('output',0);
  input.signal(0,'prepare',async ctx=>{
   await ctx.set(progress,1,{silent:true});
   await ctx.set(output,ctx.value,{silent:true});
   ctx.emit(progress);started();await gate;
  });
  return {input,progress,output};
 });
 const bridge=createGovernor(factory);let ports;const order=[];
 const View=()=>{ports=bridge.useGovernor();return h('span',null,useNanoState(ports.progress)+':'+useNanoState(ports.output)+':'+useNanoState(ports.input));};
 try{
  await act(async()=>ui.root.render(h(bridge.Provider,null,h(View))));
  ports.progress.subscribe(()=>order.push('progress'));ports.input.subscribe(()=>order.push('input'));ports.output.subscribe(()=>order.push('output'));
  let result;
  await act(async()=>{result=ports.input.set(7,{all:true});await ready;});
  assert.equal(ui.host.textContent,'1:0:0');assert.deepEqual(order,['progress']);
  await act(async()=>{release();await result;});
  assert.equal(ui.host.textContent,'1:7:7');assert.deepEqual(order,['progress','input','output']);
 }finally{release();await ui.close();}
});

test('useNanoState unsubscribes on unmount',async()=>{
 const ui=setup();let listeners=0;
 const port={getSnapshot:()=>1,getServerSnapshot:()=>1,subscribe:()=>{listeners++;return()=>{listeners--;};}};
 const View=()=>h('span',null,useNanoState(port));
 try{await act(async()=>ui.root.render(h(StrictMode,null,h(View))));assert.equal(listeners,1);}
 finally{await ui.close();}
 assert.equal(listeners,0);
});

test('server rendering reads initial snapshot without a browser',()=>{
 const bridge=createGovernor(definition);
 const View=()=>h('span',null,useNanoState(bridge.useGovernor().quantity));
 assert.equal(renderToString(h(bridge.Provider,null,h(View))),'<span>0</span>');
});

test('hydration matches the server snapshot and remains reactive',async()=>{
 const bridge=createGovernor(definition);let ports;
 const View=()=>{ports=bridge.useGovernor();return h('span',null,useNanoState(ports.quantity));};
 const tree=h(bridge.Provider,null,h(View));
 const html=renderToString(tree);
 const dom=new JSDOM('<div id="root">'+html+'</div>',{url:'http://localhost'});
 globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const host=document.getElementById('root');const errors=[];let root;
 try{
  await act(async()=>{root=hydrateRoot(host,tree,{onRecoverableError:e=>errors.push(e)});});
  assert.deepEqual(errors,[]);assert.equal(host.textContent,'0');
  await act(async()=>ports.quantity.set(3,{silent:true}));assert.equal(host.textContent,'3');
 }finally{if(root)await act(async()=>root.unmount());dom.window.close();delete globalThis.window;delete globalThis.document;delete globalThis.IS_REACT_ACT_ENVIRONMENT;}
});

test('using a Governor outside its provider fails explicitly',()=>{
 const bridge=createGovernor(definition);
 const View=()=>h('span',null,String(bridge.useGovernor()));
 assert.throws(()=>renderToString(h(View)),/Governor Provider is missing/);
});
