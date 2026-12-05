'use client';
import {useState,useEffect,useCallback} from 'react';
import {Box,Button,Stack,Typography,TextField,MenuItem,Dialog,DialogTitle,DialogContent,DialogActions,Alert} from '@mui/material';
import {FileInput,Graph,Code,Panel,download} from './shared';
import {emptyProject,newGovernor,newState,newSignal,validate,generate,generateGovernor,generateSignal,removeSignal} from '../public/model.mjs';
import {demoProject} from '../public/demo.mjs';
import {drawGraph} from '../public/graph.mjs';

const unique=(prefix,items)=>{let i=1;while(items.some(x=>x.name===prefix+i))i++;return prefix+i;};
const field=(label,value,onChange,options,multiline=false)=><TextField size="small" fullWidth label={label} value={value??''} onChange={e=>onChange(e.target.value)} select={!!options} multiline={multiline} minRows={multiline?3:undefined}>{options?.map(o=><MenuItem key={o} value={o}>{o}</MenuItem>)}</TextField>;
const locate=(project,selection)=>{
 const g=project.governors[selection.g],s=selection.kind==='governor'?undefined:g?.states[selection.s];
 const parent=s?.signals[selection.i];
 const value=selection.kind==='governor'?g:selection.kind==='state'?s:selection.kind==='parallel'?s?.parallel[selection.p]:selection.c==null?parent:parent?.children[selection.c];
 return {g,s,parent,value};
};
const first=project=>project.governors.length?{kind:project.governors[0].states.length?'state':'governor',g:0,s:0}:{kind:'none'};
const indices=text=>text.split(',').map(x=>x.trim()?Number(x):NaN);
export default function Creator(){
 const [project,setProject]=useState(demoProject),[selection,setSelection]=useState({kind:'state',g:0,s:0}),[zoom,setZoom]=useState(1),[dialog,setDialog]=useState(null),[notice,setNotice]=useState(''),[ready,setReady]=useState(false);
 useEffect(()=>{try{const saved=localStorage.getItem('nanostate-studio-v1');if(saved){const p=validate(JSON.parse(saved));setProject(p);setSelection(first(p));}}catch{}setReady(true);},[]);
 const {g,s,value}=locate(project,selection);
 let files=[],error='';
 try{files=generate(project);}catch(e){error=e.message;}
 useEffect(()=>{if(ready)try{validate(project);localStorage.setItem('nanostate-studio-v1',JSON.stringify(project));}catch{}},[project,ready]);
 const edit=fn=>{setProject(old=>{const next=structuredClone(old);fn(locate(next,selection),next);return next;});};
 const replace=(p,problem)=>{try{if(problem)throw problem;validate(p);setProject(p);setSelection(first(p));setNotice('Proyecto cargado');}catch(e){setNotice(e.message);}};
 const selectItem=useCallback(item=>{
  const gi=project.governors.indexOf(g);
  if(item.kind==='governor')return {kind:'governor',g:gi};
  if(item.kind==='state')return {kind:'state',g:gi,s:g.states.indexOf(item.value)};
  if(item.kind==='parallel')return {kind:'parallel',g:gi,s:g.states.indexOf(item.state),p:item.state.parallel.indexOf(item.value)};
  const [i,c]=String(item.index).split('.').map(Number);
  return {kind:'signal',g:gi,s:g.states.indexOf(item.state),i,c};
 },[project,g]);
 const blockCode=useCallback(item=>{
  if(item.kind==='governor')return generateGovernor(item.value);
  if(item.kind==='state'){const v=JSON.parse(item.value.initial);return 'const '+item.value.name+' = state<'+(v===null||typeof v==='object'?'unknown':typeof v)+'>('+JSON.stringify(item.value.name)+', '+JSON.stringify(v)+');';}
  if(item.kind==='signal')return generateSignal(item.state.name,item.value,item.index,item.end);
  return item.state.name+'.parallel('+JSON.stringify(item.value.indices)+(item.value.priority.trim()?', { Priority: ({ state, candidates }) => {\n'+item.value.priority+'\n} }':'')+');';
 },[]);
 const draw=useCallback(host=>{if(g&&!error)drawGraph(host,g,s,item=>setSelection(selectItem(item)),item=>{try{setDialog(blockCode(item));}catch(e){setNotice(e.message);}},zoom);else host.replaceChildren();},[g,s,error,selectItem,blockCode,zoom]);
 const currentItem=()=>({kind:selection.kind,value,state:s,index:selection.c==null?selection.i:selection.i+'.'+selection.c,end:selection.c!=null&&selection.c===s.signals[selection.i].children.length-1});
 const change=(key,val)=>edit(({value})=>{value[key]=val;});
 const rename=name=>edit(({g,value})=>{const old=value.name;value.name=name;for(const state of g.states)for(const sig of state.signals)for(const part of [sig,...sig.children]){for(const w of part.writes)if(w.target===old)w.target=name;if(part.emit)part.emit=part.emit.map(x=>x===old?name:x);}});
 const remove=()=>{
  if(!confirm('¿Eliminar el bloque seleccionado?'))return;
  if(selection.kind==='state'&&g.states.some(t=>t!==s&&t.signals.some(sig=>[sig,...sig.children].some(p=>p.writes.some(w=>w.target===s.name)||p.emit?.includes(s.name))))){setNotice('Elimina primero las conexiones al estado');return;}
  edit(({g,s},p)=>{if(selection.kind==='governor')p.governors.splice(selection.g,1);else if(selection.kind==='state')g.states.splice(selection.s,1);else if(selection.kind==='parallel')s.parallel.splice(selection.p,1);else if(selection.c==null)removeSignal(s,selection.i);else s.signals[selection.i].children.splice(selection.c,1);});
  setSelection(selection.kind==='governor'?{kind:'none'}:selection.kind==='state'?{kind:'governor',g:selection.g}:{kind:'state',g:selection.g,s:selection.s});
 };
 return <Stack spacing={2}>
  <Stack direction="row" gap={1} flexWrap="wrap">
   <Button onClick={()=>{if(confirm('¿Crear proyecto vacío?'))replace(emptyProject());}}>Nuevo</Button><Button onClick={()=>{if(confirm('¿Cargar ejemplo?'))replace(demoProject());}}>Ejemplo</Button><FileInput label="Importar proyecto" onRead={replace}/>
   <Button disabled={!!error} onClick={()=>download('nanostate-project.json',JSON.stringify(project,null,2),'application/json')}>Exportar JSON</Button><Button disabled={!!error} onClick={()=>files.forEach(f=>download(f.name,f.code))}>Exportar TypeScript</Button>
  </Stack>
  {notice&&<Alert onClose={()=>setNotice('')}>{notice}</Alert>}{error&&<Alert severity="error">{error}</Alert>}
  <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',lg:'220px minmax(0,1fr) 340px'},gap:2}}>
   <Panel><Typography variant="h6">Proyecto</Typography>
    <Button onClick={()=>{const i=project.governors.length;edit((_,p)=>p.governors.push(newGovernor(unique('Governor',p.governors))));setSelection({kind:'governor',g:i});}}>+ Governor</Button>
    {project.governors.map((gov,gi)=><Box key={gi}><Button onClick={()=>setSelection({kind:'governor',g:gi})}>{gov.name}</Button>{gov.states.map((st,si)=><Box key={si} sx={{pl:1}}><Button onClick={()=>setSelection({kind:'state',g:gi,s:si})}>{st.name}</Button>{g===gov&&s===st&&st.signals.map((sig,i)=><Box key={i} sx={{pl:1}}><Button size="small" onClick={()=>setSelection({kind:'signal',g:gi,s:si,i})}>[{i}] {sig.name}</Button>{sig.children.map((c,j)=><Button key={j} size="small" fullWidth onClick={()=>setSelection({kind:'signal',g:gi,s:si,i,c:j})}>[{i}.{j}] {c.name}</Button>)}</Box>)}</Box>)}</Box>)}
   </Panel>
   <Panel><Stack direction="row" gap={1} flexWrap="wrap"><Button disabled={!g} onClick={()=>{const i=g.states.length;edit(({g})=>g.states.push(newState(unique('state',g.states))));setSelection({kind:'state',g:selection.g,s:i});}}>+ State</Button><Button disabled={!s} onClick={()=>{const i=s.signals.length;edit(({s})=>s.signals.push(newSignal('signal'+i)));setSelection({kind:'signal',g:selection.g,s:selection.s,i});}}>+ Signal</Button><Button disabled={!s||s.signals.length<2} onClick={()=>{const p=s.parallel.length;edit(({s})=>s.parallel.push({indices:[0,1],priority:''}));setSelection({kind:'parallel',g:selection.g,s:selection.s,p});}}>+ Parallel</Button><Button onClick={()=>setZoom(z=>Math.max(.5,z-.25))}>−</Button><Button onClick={()=>setZoom(z=>Math.min(2.5,z+.25))}>+</Button></Stack><Typography variant="caption">Selecciona un bloque para editarlo; doble clic para ver su código.</Typography><Graph draw={draw}/></Panel>
   <Panel><Typography variant="h6">Propiedades</Typography>
    {value&&<>
     {selection.kind!=='parallel'&&field('Nombre',value.name,n=>selection.kind==='state'?rename(n):change('name',n))}
     {selection.kind==='state'&&<>{field('Clasificación',s.kind,n=>change('kind',n),['unclassified','transaction','common','consequence'])}{field('Valor inicial JSON',s.initial,n=>change('initial',n),null,true)}{s.parallel.map((p,i)=><Button key={i} onClick={()=>setSelection({kind:'parallel',g:selection.g,s:selection.s,p:i})}>Parallel [{p.indices.join(', ')}]</Button>)}</>}
     {selection.kind==='parallel'&&<>{field('Índices',value.indices.join(','),n=>change('indices',indices(n)))}{field('Priority',value.priority,n=>change('priority',n),null,true)}</>}
     {selection.kind==='signal'&&<>
      {field('Efecto TypeScript',value.code,n=>change('code',n),null,true)}
      {value.writes.map((w,i)=><Panel key={i}>{field('Destino',w.target,n=>edit(({value})=>value.writes[i].target=n),g.states.map(t=>t.name))}{field('Expresión',w.expression,n=>edit(({value})=>value.writes[i].expression=n))}{field('Propagación',w.mode,n=>edit(({value})=>{value.writes[i].mode=n;if(n==='until')value.writes[i].until=0;}),['silent','all','until'])}{w.mode==='until'&&field('Hasta',w.until,n=>edit(({value})=>value.writes[i].until=Number(n)))}<Button onClick={()=>edit(({value})=>value.writes.splice(i,1))}>Quitar escritura</Button></Panel>)}
      <Button onClick={()=>edit(({g,value})=>value.writes.push({target:g.states.find(t=>t!==s)?.name??s.name,expression:'context.value',mode:'silent'}))}>+ Escritura</Button>
      {field('Emisión',value.emit===null?'none':value.emit.length?'selected':'all',n=>change('emit',n==='none'?null:n==='all'?[]:[g.states[0].name]),['none','selected','all'])}
      {!!value.emit?.length&&field('Destinos ordenados',value.emit.join(','),n=>change('emit',n.split(',').map(x=>x.trim())))}
      {selection.c==null&&<Button onClick={()=>edit(({value})=>value.children.push(newSignal('internal'+value.children.length)))}>+ Señal interna</Button>}
     </>}
     <Button disabled={!!error} onClick={()=>setDialog(blockCode(currentItem()))}>Ver código del bloque</Button><Button color="error" onClick={remove}>Eliminar bloque</Button>
    </>}
    <Typography variant="h6">Código generado</Typography><Code>{files.map(f=>f.code).join('\n\n')}</Code>
   </Panel>
  </Box>
  <Dialog open={dialog!==null} onClose={()=>setDialog(null)} fullWidth maxWidth="md"><DialogTitle>Código del bloque</DialogTitle><DialogContent><Code>{dialog}</Code></DialogContent><DialogActions><Button onClick={()=>setDialog(null)}>Cerrar</Button></DialogActions></Dialog>
 </Stack>;
}
