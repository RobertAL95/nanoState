// The layout is derived from execution order, not stored as runtime data.
export const drawGraph = (host,g,s,select,showCode,zoom) => {
 host.replaceChildren();
 if(!g)return;
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');host.append(svg);
 const add=(tag,attrs,label,parent=svg)=>{const el=document.createElementNS(ns,tag);for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));if(label!==undefined)el.textContent=label;parent.append(el);return el;};
 const defs=add('defs',{});const marker=add('marker',{id:'arrow',markerWidth:8,markerHeight:8,refX:7,refY:4,orient:'auto'},undefined,defs);add('path',{d:'M0 0 L8 4 L0 8 Z',fill:'#94a3b8'},undefined,marker);
 const line=(d,dashed=false)=>add('path',{d,fill:'none',stroke:'#94a3b8','stroke-width':1.5,'stroke-dasharray':dashed?'5 4':'none','marker-end':'url(#arrow)'});
 const node=(x,y,label,sub,color,item)=>{const group=add('g',{role:'button',tabindex:0,'aria-label':label});add('rect',{x,y,width:210,height:52,rx:7,fill:'#172131',stroke:color},undefined,group);add('text',{x:x+10,y:y+21,fill:'#e2e8f0','font-size':13},label.length>28?label.slice(0,26)+'…':label,group);add('text',{x:x+10,y:y+39,fill:color,'font-size':10},sub,group);add('title',{},label,group);group.addEventListener('click',()=>select(item));group.addEventListener('dblclick',()=>showCode(item));group.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();select(item);}});};
 const colors={transaction:'#60a5fa',common:'#facc15',consequence:'#4ade80',unclassified:'#94a3b8'};
 node(20,20,g.name,'Governor','#a5b4fc',{kind:'governor',value:g});
 let width=520,y=92;
 if(s){
 line('M125 72 V92');node(20,y,s.name,s.kind,colors[s.kind],{kind:'state',value:s});y+=76;
 const row=(signal,index,x,top,child=false,end=false)=>{const item={kind:'signal',value:signal,index,state:s,end};node(x,top,'['+index+'] '+signal.name,child?'Internal'+(end?' · END':''):'Signal','#a5b4fc',item);let dy=0;for(const w of signal.writes){const target=g.states.find(t=>t.name===w.target);if(!target)continue;line('M'+(x+210)+' '+(top+26)+' H'+(x+230)+' V'+(top+dy+26)+' H'+(x+250),true);node(x+250,top+dy,target.name,w.mode,colors[target.kind],{kind:'state',value:target});dy+=64;}if(signal.emit!==null){add('text',{x:x+250,y:top+dy+18,fill:'#facc15','font-size':12},'emit: '+(signal.emit.join(' → ')||'all pending'));dy+=30;}return Math.max(76,dy+12);};
 const branch=(signal,index,x,top)=>{let pos=top;for(const [i,c] of signal.children.entries()){pos+=row(c,index+'.'+i,x,pos,true,i===signal.children.length-1);line('M'+(x+105)+' '+(pos-24)+' V'+pos);}return pos+row(signal,index,x,pos);};
 const used=new Set();let previous=144;
 for(const [i,signal] of s.signals.entries()){
 if(used.has(i))continue;
 const group=s.parallel.find(p=>p.indices[0]===i);
 if(!group){line('M125 '+previous+' V'+y);y=branch(signal,i,20,y);previous=y-24;continue;}
 const top=y;const split=y+26;const start=y+46;const branches=group.indices.map((index,col)=>{used.add(index);const x=20+col*500;width=Math.max(width,x+480);return {x,index,signal:s.signals[index]};});
 const maxHeight=Math.max(...branches.map(b=>[...b.signal.children,b.signal].reduce((sum,sg)=>sum+Math.max(76,sg.writes.length*64+(sg.emit!==null?30:0)+12),0)));
 add('rect',{x:8,y:top,width:branches.length*500,height:maxHeight+80,rx:8,fill:'#12302e','fill-opacity':.6,stroke:'#2dd4bf','stroke-dasharray':'6 4'});
 const heading=add('text',{x:20,y:top+18,fill:'#5eead4','font-size':12',role:'button',tabindex:0},'Parallel · '+(group.priority.trim()?'Priority':'strict'));
 const item={kind:'parallel',value:group,state:s};heading.addEventListener('click',()=>select(item));heading.addEventListener('dblclick',()=>showCode(item));heading.addEventListener('keydown',e=>{if(e.key==='Enter')select(item);});
 line('M125 '+previous+' V'+split);
 const join=start+maxHeight+12;
 for(const b of branches){line('M125 '+split+' H'+(b.x+105)+' V'+start);const bottom=branch(b.signal,b.index,b.x,start);line('M'+(b.x+105)+' '+(bottom-24)+' V'+join+' H125');}
 previous=join;y=join+34;
 }
 line('M125 '+previous+' V'+y);add('rect',{x:20,y,width:210,height:42,rx:6,fill:'#153327',stroke:'#4ade80'});add('text',{x:30,y:y+25,fill:'#4ade80','font-size':12},'Final publication · on success');y+=70;
 }else{for(const state of g.states){node(20,y,state.name,state.kind,colors[state.kind],{kind:'state',value:state});y+=70;}}
 svg.setAttribute('viewBox','0 0 '+width+' '+Math.max(y,160));svg.setAttribute('width',width*zoom);svg.setAttribute('height',Math.max(y,160)*zoom);
};