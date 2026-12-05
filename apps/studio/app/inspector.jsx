'use client';
import {useState,useEffect,useCallback} from 'react';
import {Box,Button,Stack,Typography,TextField,Tabs,Tab,Alert,Chip} from '@mui/material';
import {FileInput,Graph,Code,Panel} from './shared';
import {renderGraph} from '../../../packages/devtools/src/graph.js';

const checkManifest = value => {
  if(value?.version!==2 || !Array.isArray(value.governors) || !Array.isArray(value.diagnostics) || !Array.isArray(value.externalTransitions)) throw new Error('Se requiere Manifest v2');
  for(const g of value.governors) {
    if(typeof g.name!=='string'||!Array.isArray(g.states))throw new Error('Governor inválido');
    for(const s of g.states) {
      if(typeof s.id!=='string'||typeof s.name!=='string'||!Array.isArray(s.signals)||!Array.isArray(s.parallel))throw new Error('State inválido');
      for(const signal of s.signals)if(!Array.isArray(signal.transitions)||!Array.isArray(signal.emissions))throw new Error('Signal inválida');
    }
  }
  return value;
};
const local = item => item.location ? item.location.file+':'+item.location.line+':'+item.location.column : '';
export default function Inspector(){
  const [manifest,setManifest]=useState(null),[selected,setSelected]=useState(null),[view,setView]=useState('Explorer'),[query,setQuery]=useState(''),[error,setError]=useState(''),[source,setSource]=useState(null),[localMode,setLocalMode]=useState(false);
  const load=(data,problem)=>{try{if(problem)throw problem;setManifest(checkManifest(data));setSelected(data.governors.flatMap(g=>g.states)[0]?.id??null);setSource(null);setLocalMode(false);setError('');}catch(e){setError(e.message);}};
  useEffect(()=>{
    if(process.env.NEXT_PUBLIC_STUDIO_LOCAL!=='1')return;
    let active=true;
    const refresh=async()=>{try{const response=await fetch('/api/manifest',{cache:'no-store'});if(!response.ok)throw new Error('Scanner local no disponible');const data=checkManifest(await response.json());if(active){setManifest(data);setLocalMode(true);setSelected(old=>old==='external'||data.governors.some(g=>g.states.some(s=>s.id===old))?old:data.governors.flatMap(g=>g.states)[0]?.id??null);setError('');}}catch(e){if(active)setError(e.message);}};
    refresh();const timer=setInterval(refresh,2500);return()=>{active=false;clearInterval(timer);};
  },[]);
  const governor=manifest?.governors.find(g=>g.states.some(s=>s.id===selected));
  const state=governor?.states.find(s=>s.id===selected);
  const select=useCallback(id=>{setSelected(id);setSource(null);},[]);
  const draw=useCallback(host=>{if(state&&governor){host.replaceChildren();renderGraph(document,host,governor,state,select);}},[state,governor,select]);
  const readSource=async signal=>{setSource(null);try{const response=await fetch('/api/source?id='+encodeURIComponent(signal.id),{cache:'no-store'});if(!response.ok)throw new Error('Código fuente no disponible. Usa --source en modo local.');setSource(await response.json());setError('');}catch(e){setError(e.message);}};
  const transition=t=><Box key={t.id}><Button size="small" disabled={!t.targetStateId} onClick={()=>select(t.targetStateId)}>→ {t.target}</Button><Typography variant="caption">{t.propagation?.mode} · {t.phase} · {local(t)}</Typography></Box>;
  return <Stack spacing={2}>
    <Stack direction="row" spacing={1} flexWrap="wrap"><FileInput label="Importar Manifest v2" onRead={load}/><Chip label={localMode?'Scanner local':'Inspección sin acceso a archivos locales'}/></Stack>
    {error&&<Alert severity="error">{error}</Alert>}
    {!manifest?<Alert severity="info">Importa el JSON generado por nanostate scan. En modo local se actualiza automáticamente.</Alert>:<Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'250px minmax(0,1fr)'},gap:2}}>
      <Panel><TextField size="small" label="Buscar" value={query} onChange={e=>setQuery(e.target.value)}/>
        {manifest.governors.map(g=><Box key={g.id}><Typography variant="subtitle2">{g.name}</Typography>{g.states.filter(s=>[g.name,s.name,...s.signals.map(x=>x.name)].join(' ').toLowerCase().includes(query.toLowerCase())).map(s=><Button fullWidth key={s.id} variant={selected===s.id?'contained':'text'} onClick={()=>select(s.id)}>{s.name} · {s.kind}</Button>)}</Box>)}
        <Button onClick={()=>select('external')}>Transiciones externas ({manifest.externalTransitions.length})</Button>
        <Typography variant="subtitle2">Diagnósticos ({manifest.diagnostics.length})</Typography>{manifest.diagnostics.map((d,i)=><Alert key={i} severity="warning">{d.code} · {d.message} · {local(d)}</Alert>)}
      </Panel>
      <Panel>{selected==='external'?manifest.externalTransitions.map(transition):state&&<>
        <Typography variant="h5">{governor.name} / {state.name}</Typography><Typography variant="caption">{local(state)} · publicación al completar correctamente</Typography>
        <Tabs value={view} onChange={(_,v)=>{setView(v);setSource(null);}}>{['Explorer','Graph','Source'].map(v=><Tab key={v} value={v} label={v}/>)}</Tabs>
        {view==='Graph'&&<Graph draw={draw}/>}
        {view==='Explorer'&&<>
          {state.parallel.map(p=><Alert key={p.id} severity={p.resolution==='dynamic'?'warning':'info'}>Parallel [{p.indices.join(', ')}] · {p.conflictPolicy}</Alert>)}
          {state.signals.map(s=><Box key={s.id} sx={{p:2,ml:s.parentIndex!=null?3:0,border:1,borderColor:'divider',borderRadius:1}}>
            <Typography variant="h6">[{s.index??'?'}] {s.name} {s.end?'· END':''}</Typography><Typography variant="caption">{local(s)} · {s.resolution}</Typography>
            {s.transitions.map(transition)}
            {s.emissions.map(e=><Stack key={e.id} direction="row" alignItems="center" flexWrap="wrap"><Typography color="warning.main">emit() · {e.phase}</Typography>{e.mode==='all-pending'?' Todos los pendientes':e.targets.map((t,i)=><Button key={i} size="small" disabled={!t.stateId} onClick={()=>select(t.stateId)}>{i+1}. {t.name??'?'}</Button>)}</Stack>)}
          </Box>)}
        </>}
        {view==='Source'&&<><Alert severity="info">Solo lectura local y explícitamente habilitada; el sitio público no recibe archivos fuente.</Alert>{state.signals.map(s=><Button key={s.id} disabled={!localMode} onClick={()=>readSource(s)}>{s.index} · {s.name}</Button>)}{source&&<Code>{source.text}</Code>}</>}
      </>}</Panel>
    </Box>}
  </Stack>;
}
