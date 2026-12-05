import {emptyProject,newGovernor,newState,newSignal,validate,generate,generateGovernor,generateSignal,removeSignal} from './model.mjs';
import {demoProject} from './demo.mjs';
import {drawGraph} from './graph.mjs';

const $ = id => document.getElementById(id);
const storageKey='nanostate-studio-v1';
let project=emptyProject(), governor=null, state=null, selected=null, zoom=1;
const status=(message,error=false)=>{$('status').textContent=message;$('status').className=error?'error':'';};
const el=(tag,text,parent)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;parent.append(node);return node;};
const button=(label,parent,action)=>{const node=el('button',label,parent);node.addEventListener('click',action);return node;};
const field=(label,value,change,options)=> {
 const wrapper=el('label',undefined,$('properties'));wrapper.className='field';el('span',label,wrapper);
 const input=el(Array.isArray(options)?'select':options==='textarea'?'textarea':'input',undefined,wrapper);
 if(Array.isArray(options))for(const v of options){const option=el('option',v,input);option.value=v;}
 input.value=value;
 input.addEventListener('change',()=>{change(input.value);refresh();});
 return input;
};
const choose=item=>{
 selected=item;
 if(item.kind==='governor'){governor=item.value;state=null;}
 if(item.kind==='state')state=item.value;
 if(item.kind==='signal'||item.kind==='parallel')state=item.state;
 refresh();
};
const uniqueName=(prefix,items)=>{let i=1;while(items.some(item=>item.name===prefix+i))i++;return prefix+i;};
const blockCode=item=>{
 if(item.kind==='governor')return generateGovernor(item.value);
 if(item.kind==='state'){
  const s=item.value;
  const value=JSON.parse(s.initial);
  const type=value===null||typeof value==='object'?'unknown':typeof value;
  return '/** @nanoState '+s.kind+' */\nconst '+s.name+' = state<'+type+'>('+JSON.stringify(s.name)+', '+JSON.stringify(value)+');';
 }
 if(item.kind==='signal')return generateSignal(item.state.name,item.value,item.index,item.end);
 if(item.kind==='parallel')return item.state.name+'.parallel('+JSON.stringify(item.value.indices)+(item.value.priority.trim()?', { Priority: ({ state, candidates }) => {\n'+item.value.priority+'\n} }':'')+');';
 return '';
};
const showCode=item=>{try{$('blockCode').textContent=blockCode(item);$('dialog').showModal();}catch(error){status(error.message,true);}};
const setProject=next=>{validate(next);project=next;governor=project.governors[0]??null;state=governor?.states[0]??null;selected=state?{kind:'state',value:state}:governor?{kind:'governor',value:governor}:null;refresh();};
const updateStateName=(s,name)=>{
 const old=s.name;s.name=name;
 for(const item of governor.states)for(const signal of item.signals)for(const part of [signal,...signal.children]){
  for(const w of part.writes)if(w.target===old)w.target=name;
  if(part.emit)part.emit=part.emit.map(n=>n===old?name:n);
 }
};
const signalItem=(signal,index,end=false)=>({kind:'signal',value:signal,index,state,end});
const properties=()=>{
 const host=$('properties');host.replaceChildren();
 if(!selected){el('p','Crea un Governor para comenzar.',host);return;}
 const item=selected,v=item.value;
 if(item.kind==='governor'){
  field('Nombre',v.name,n=>v.name=n);
  button('Eliminar Governor',host,()=>{if(confirm('¿Eliminar Governor y sus estados?')){project.governors=project.governors.filter(g=>g!==v);governor=project.governors[0]??null;state=null;selected=governor?{kind:'governor',value:governor}:null;refresh();}});
 }else if(item.kind==='state'){
  field('Nombre',v.name,n=>updateStateName(v,n));
  field('Clasificación',v.kind,n=>v.kind=n,['unclassified','transaction','common','consequence']);
  field('Valor inicial (JSON)',v.initial,n=>v.initial=n,'textarea');
  for(const [i,group] of v.parallel.entries()){
   const card=el('div',undefined,host);card.className='subpanel';
   el('strong','Parallel ['+group.indices.join(', ')+']',card);
   const input=el('input',undefined,card);input.value=group.indices.join(',');input.setAttribute('aria-label','Índices Parallel');
   input.addEventListener('change',()=>{group.indices=input.value.split(',').map(x=>x.trim()===''?NaN:Number(x));refresh();});
   el('p','Priority personalizado (opcional)',card);
   const code=el('textarea',undefined,card);code.value=group.priority;code.addEventListener('change',()=>{group.priority=code.value;refresh();});
   button('Eliminar bloque',card,()=>{v.parallel.splice(i,1);refresh();});
  }
  button('Eliminar estado',host,()=>{
   const referenced=governor.states.some(s=>s!==v&&s.signals.some(sig=>[sig,...sig.children].some(p=>p.writes.some(w=>w.target===v.name)||p.emit?.includes(v.name))));
   if(referenced){status('Elimina primero las conexiones hacia este estado.',true);return;}
   if(!confirm('¿Eliminar estado y señales?'))return;
   governor.states=governor.states.filter(s=>s!==v);state=null;selected={kind:'governor',value:governor};refresh();
  });
 }else if(item.kind==='parallel'){
  field('Índices consecutivos',v.indices.join(','),n=>v.indices=n.split(',').map(x=>x.trim()===''?NaN:Number(x)));
  field('Priority personalizado',v.priority,n=>v.priority=n,'textarea');
  button('Eliminar bloque',host,()=>{state.parallel=state.parallel.filter(g=>g!==v);selected={kind:'state',value:state};refresh();});
 }else{
  field('Nombre de señal',v.name,n=>v.name=n);
  field('Efecto TypeScript (opcional)',v.code,n=>v.code=n,'textarea');
  el('p','Escrituras: se ejecutan después del efecto personalizado.',host);
  for(const [i,w] of v.writes.entries()){
   const card=el('div',undefined,host);card.className='subpanel';
   const target=el('select',undefined,card);for(const s of governor.states){const opt=el('option',s.name,target);opt.value=s.name;}target.value=w.target;
   target.addEventListener('change',()=>{w.target=target.value;refresh();});
   const expression=el('input',undefined,card);expression.value=w.expression;expression.setAttribute('aria-label','Expresión del valor');expression.addEventListener('change',()=>{w.expression=expression.value;refresh();});
   const mode=el('select',undefined,card);for(const m of ['silent','all','until'])el('option',m,mode);mode.value=w.mode;mode.addEventListener('change',()=>{w.mode=mode.value;if(w.mode==='until')w.until=0;refresh();});
   if(w.mode==='until'){const until=el('input',undefined,card);until.type='number';until.min='0';until.value=w.until;until.addEventListener('change',()=>{w.until=Number(until.value);refresh();});}
   button('Quitar conexión',card,()=>{v.writes.splice(i,1);refresh();});
  }
  button('+ Escritura / conexión',host,()=>{v.writes.push({target:governor.states[0].name,expression:'context.value',mode:'silent'});refresh();});
  field('Emisión',''+(v.emit===null?'none':v.emit.length?'selected':'all'),mode=>{v.emit=mode==='none'?null:mode==='all'?[]:[governor.states[0].name];},['none','selected','all']);
  if(v.emit?.length)field('Destinos de emisión (orden separados por coma)',v.emit.join(', '),value=>v.emit=value.split(',').map(x=>x.trim()).filter(Boolean));
  if(typeof item.index==='number')button('+ Señal interna',host,()=>{v.children.push(newSignal('internal'+v.children.length));refresh();});
  button('Eliminar señal',host,()=>{
   if(typeof item.index==='number')removeSignal(state,item.index);
   else {const [p,i]=item.index.split('.').map(Number);state.signals[p].children.splice(i,1);}
   selected={kind:'state',value:state};refresh();
  });
 }
 button('Ver código del bloque',host,()=>showCode(selected));
};
const refresh=()=>{
 const tree=$('tree');tree.replaceChildren();
 for(const g of project.governors){
  const b=button(g.name,tree,()=>choose({kind:'governor',value:g}));b.className='tree-item'+(g===governor?' selected':'');
  if(g!==governor)continue;
  for(const s of g.states){
   const b=button('  '+s.name,tree,()=>choose({kind:'state',value:s}));b.className='tree-item'+(s===state?' selected':'');
   if(s!==state)continue;
   for(const [i,sig] of s.signals.entries()){
    button('['+i+'] '+sig.name,tree,()=>choose(signalItem(sig,i))).className='tree-item';
    for(const [j,c] of sig.children.entries())button('  ['+i+'.'+j+'] '+c.name,tree,()=>choose(signalItem(c,i+'.'+j,j===sig.children.length-1))).className='tree-item';
   }
  }
 }
 $('title').textContent=governor?governor.name+(state?' / '+state.name:''):'Arquitectura';
 $('addState').disabled=!governor;$('addSignal').disabled=!state;$('addParallel').disabled=!state||state.signals.length<2;
 properties();
 try{
  const files=generate(project);$('code').textContent=files.map(f=>f.code).join('\n\n');
  drawGraph($('canvas'),governor,state,choose,showCode,zoom);
  try{localStorage.setItem(storageKey,JSON.stringify(project));}catch{}
  status('Proyecto válido · '+project.governors.length+' Governor(s). El código no se ejecuta en el editor.');
 }catch(error){$('code').textContent='Corrige la configuración para generar código.';$('canvas').replaceChildren();status(error.message,true);}
};
const download=(name,content,type)=>{const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('new').onclick=()=>{if(confirm('¿Crear un proyecto vacío?'))setProject(emptyProject());};
$('demo').onclick=()=>{if(confirm('¿Cargar el ejemplo?'))setProject(demoProject());};
$('addGovernor').onclick=()=>{const g=newGovernor(uniqueName('Governor',project.governors));project.governors.push(g);choose({kind:'governor',value:g});};
$('addState').onclick=()=>{const s=newState(uniqueName('state',governor.states));governor.states.push(s);choose({kind:'state',value:s});};
$('addSignal').onclick=()=>{const s=newSignal('signal'+state.signals.length);state.signals.push(s);choose(signalItem(s,state.signals.length-1));};
$('addParallel').onclick=()=>{const raw=prompt('Índices consecutivos del bloque (ej. 1,2)');if(raw===null)return;state.parallel.push({indices:raw.split(',').map(x=>x.trim()===''?NaN:Number(x)),priority:''});choose({kind:'state',value:state});};
$('zoomIn').onclick=()=>{zoom=Math.min(2.5,zoom+.25);refresh();};$('zoomOut').onclick=()=>{zoom=Math.max(.5,zoom-.25);refresh();};
$('save').onclick=()=>{try{validate(project);download('nanostate-project.json',JSON.stringify(project,null,2),'application/json');}catch(error){status(error.message,true);}};
$('export').onclick=()=>{try{const files=generate(project);if(!files.length)throw new Error('Crea un Governor primero');for(const file of files)download(file.name,file.code,'text/plain');}catch(error){status(error.message,true);}};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(generate(project).map(f=>f.code).join('\n\n'));status('Código copiado');}catch(error){status(error.message,true);}};
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{try{const file=$('file').files[0];if(!file)return;if(file.size>1000000)throw new Error('Proyecto demasiado grande');const next=JSON.parse(await file.text());validate(next);if(confirm('¿Reemplazar proyecto actual?'))setProject(next);}catch(error){status(error.message,true);}finally{$('file').value='';}};
try{const saved=localStorage.getItem(storageKey);setProject(saved?JSON.parse(saved):demoProject());}catch{setProject(demoProject());}
