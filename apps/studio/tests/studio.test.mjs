import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generate,validate,removeSignal,emptyProject} from '../public/model.mjs';
import {demoProject} from '../public/demo.mjs';
import {createStudioServer} from '../server.mjs';
test('empty project generates no files',()=>assert.deepEqual(generate(emptyProject()),[]));
test('demo generates deterministic nested signals, writes, emissions and Priority',()=>{
 const p=demoProject();const [file]=generate(p);
 assert.equal(file.name,'AuthGovernor.ts');
 assert.match(file.code,/login\.signal\("0\.1", "validate"/);
 assert.match(file.code,/\{ end: true \}/);
 assert.match(file.code,/login\.parallel\(\[1,2\]/);
 assert.match(file.code,/Priority:/);
 assert.match(file.code,/context\.emit\(session, loading\)/);
 assert.deepEqual(generate(JSON.parse(JSON.stringify(p))),generate(p));
});
test('invalid state name, JSON and parallel emission are rejected',()=>{
 const p=demoProject();p.governors[0].states[0].name='bad name';assert.throws(()=>validate(p),/Invalid state/);
 const q=demoProject();q.governors[0].states[0].initial='not JSON';assert.throws(()=>validate(q));
 const r=demoProject();r.governors[0].states[0].signals[1].emit=[];assert.throws(()=>validate(r),/Parallel/);
});
test('deleting a signal updates parallel indices',()=>{
 const s=demoProject().governors[0].states[0];removeSignal(s,0);assert.deepEqual(s.parallel[0].indices,[0,1]);removeSignal(s,0);assert.deepEqual(s.parallel,[]);
});
test('local server serves only fixed studio assets',async()=>{
 const server=createStudioServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{const url='http://127.0.0.1:'+server.address().port;
 const home=await fetch(url);assert.equal(home.status,200);assert.match(await home.text(),/Co-Creator/);
 assert.match(home.headers.get('content-security-policy'),/script-src 'self'/);
 assert.equal((await fetch(url+'/model.mjs')).status,200);
 assert.equal((await fetch(url+'/server.mjs')).status,404);
 assert.equal((await fetch(url,{method:'POST'})).status,405);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
