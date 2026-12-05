'use client';
import { useRef, useEffect } from 'react';
import { Box, Button, Stack } from '@mui/material';

export function FileInput({label,onRead}) {
  return <Button component="label" variant="outlined">{label}<input hidden type="file" accept=".json,application/json" onChange={async e=>{
    const file=e.target.files?.[0];e.target.value='';
    if(file)try{if(file.size>5_000_000)throw new Error('Archivo demasiado grande');onRead(JSON.parse(await file.text()));}catch(error){onRead(null,error);}
  }}/></Button>;
}
export function download(name,text,type='text/plain') {
  const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function Code({children}) {
  return <Box component="pre" sx={{p:2,bgcolor:'#0b1019',overflow:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:12,maxHeight:450}}>{children}</Box>;
}
export function Graph({draw}) {
  const host=useRef(null);
  useEffect(()=>{if(host.current)draw(host.current);return()=>host.current?.replaceChildren();},[draw]);
  return <Box ref={host} sx={{overflow:'auto',maxHeight:'70vh',minHeight:260,border:1,borderColor:'divider',borderRadius:1,backgroundImage:'radial-gradient(#334155 1px,transparent 1px)',backgroundSize:'18px 18px','& svg':{display:'block'},'& button':{color:'inherit',background:'#1e293b',border:'1px solid #475569',padding:1,cursor:'pointer'},'& .graph-viewport':{overflow:'auto',maxHeight:'60vh',touchAction:'none'},'& [role=button]':{cursor:'pointer'}}}/>;
}
export const Panel = ({children}) => <Stack spacing={1.5} sx={{minWidth:0,p:2,border:1,borderColor:'divider',borderRadius:2}}>{children}</Stack>;
