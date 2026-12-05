'use client';
import { useState } from 'react';
import { AppBar, Toolbar, Typography, Box, Tabs, Tab } from '@mui/material';
import Creator from './creator';
import Inspector from './inspector';

export default function Studio() {
  const [mode,setMode] = useState('inspector');
  return <>
    <AppBar position="static" color="transparent" elevation={0}>
      <Toolbar sx={{gap:3, flexWrap:'wrap'}}>
        <Typography variant="h6">nanoState / Studio</Typography>
        <Tabs value={mode} onChange={(_,value)=>setMode(value)}>
          <Tab label="Inspector" value="inspector"/><Tab label="Co-Creator" value="creator"/>
        </Tabs>
      </Toolbar>
    </AppBar>
    <Box sx={{p:2}} hidden={mode!=='inspector'}><Inspector/></Box>
    <Box sx={{p:2}} hidden={mode!=='creator'}><Creator/></Box>
  </>;
}
