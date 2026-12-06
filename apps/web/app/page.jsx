'use client';
import { useState } from 'react';
import { ThemeProvider, createTheme, CssBaseline, Box, Container, Stack, Typography, Button, Chip, Dialog, DialogTitle, DialogContent, DialogActions } from '@mui/material';

const theme = createTheme({
  palette: { primary: { main: '#111111' }, background: { default: '#ffffff' }, text: { primary: '#111111', secondary: '#666666' } },
  typography: { fontFamily: 'Arial, Helvetica, sans-serif', button: { textTransform: 'none', fontWeight: 600 } },
  shape: { borderRadius: 8 },
  components: { MuiButton: { styleOverrides: { root: { boxShadow: 'none', padding: '10px 18px' } } } }
});
const repository = 'https://github.com/RobertAL95/nanoState';
const packages = [
  { name: '@nanostate/core', desc: 'The framework-agnostic engine: state, signals, dispatch, execution chains and parallel orchestration.', size: '23.8 kB', url: 'https://www.npmjs.com/package/@nanostate/core' },
  { name: '@nanostate/react', desc: 'The React bridge for connecting the orchestration engine to React applications.', size: '3.9 kB', url: 'https://www.npmjs.com/package/@nanostate/react' }
];
const tools = [
  ['Core engine', 'Published alpha', 'Explicit state and signal-driven execution.'],
  ['React bridge', 'Published alpha', 'Integration with React applications.'],
  ['Static inspector', 'Prototype', 'Explore Governors, states, transitions and signals before running an application.'],
  ['Co-Creator', 'In development', 'Visual editing and deterministic code generation for orchestration flows.'],
  ['Live traces', 'Planned', 'Inspect execution at runtime alongside the static map.']
];
const command = 'npm install @nanostate/core@alpha @nanostate/react@alpha';
const section = { py: { xs: 6, md: 9 }, scrollMarginTop: 120 };
const panel = { border: '1px solid #eaeaea', borderRadius: 2, p: 3 };
const heading = { fontSize: { xs: 32, md: 44 }, fontWeight: 750, letterSpacing: '-0.045em' };

export default function Home() {
  const [open, setOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  async function copy() {
    try { await navigator.clipboard.writeText(command); setCopyStatus('Copied!'); }
    catch { setCopyStatus('Select the command and copy it manually.'); }
  }
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box component="header" sx={{ borderBottom: '1px solid #eaeaea', position: 'sticky', top: 0, zIndex: 10, bgcolor: 'rgba(255,255,255,.94)', backdropFilter: 'blur(12px)' }}>
        <Container maxWidth="lg">
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ minHeight: 68, gap: 2, flexWrap: 'wrap', py: 1 }}>
            <Stack direction="row" alignItems="center" spacing={1}>
              <Box aria-hidden="true" sx={{ width: 20, height: 20, bgcolor: '#111', transform: 'rotate(45deg)', borderRadius: '3px' }} />
              <Typography component="a" href="#top" fontWeight={800} fontSize={21} letterSpacing="-1px">nanoState</Typography>
            </Stack>
            <Stack direction="row" spacing={{ xs: 1.5, sm: 3 }} alignItems="center" useFlexGap flexWrap="wrap">
              <Typography component="a" href="#purpose" variant="body2">Purpose</Typography>
              <Typography component="a" href="#tools" variant="body2">Tools</Typography>
              <Typography component="a" href="#examples" variant="body2">Examples</Typography>
              <Typography component="a" href={repository} variant="body2">GitHub</Typography>
              <Button href="#install" variant="contained" size="small">Get started</Button>
            </Stack>
          </Stack>
        </Container>
      </Box>
      <Box component="main" id="top">
        <Box sx={{ backgroundImage: 'linear-gradient(#f2f2f2 1px, transparent 1px),linear-gradient(90deg,#f2f2f2 1px,transparent 1px)', backgroundSize: '48px 48px', borderBottom: '1px solid #eaeaea' }}>
          <Container maxWidth="lg" sx={{ py: { xs: 9, md: 15 }, textAlign: 'center' }}>
            <Chip label="Public alpha · v0.1.0-alpha.1" variant="outlined" sx={{ bgcolor: 'white', mb: 4 }} />
            <Typography component="h1" sx={{ fontSize: { xs: '3rem', md: '5.6rem' }, fontWeight: 800, letterSpacing: '-.065em', lineHeight: 1.03 }}>Make state.<br />Orchestrate effects.</Typography>
            <Typography color="text.secondary" sx={{ fontSize: { xs: 17, md: 21 }, maxWidth: 680, mx: 'auto', mt: 3, lineHeight: 1.65 }}>An experimental TypeScript engine for making application state, signals and effect execution explicit — with a dedicated React bridge.</Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="center" sx={{ mt: 4 }}>
              <Button variant="contained" href="#install">Install nanoState →</Button>
              <Button variant="outlined" href="#purpose">Explore the idea</Button>
            </Stack>
            <Typography variant="caption" color="text.secondary" display="block" mt={3}>Open source · MIT · Early development</Typography>
          </Container>
        </Box>
        <Container maxWidth="lg">
          <Box component="section" id="purpose" sx={section}>
            <Typography variant="overline" color="text.secondary">01 / Why nanoState</Typography>
            <Typography component="h2" sx={heading}>Complex flows deserve clear boundaries.</Typography>
            <Typography color="text.secondary" sx={{ maxWidth: 790, fontSize: 18, lineHeight: 1.8, mt: 2 }}>nanoState was created to explore a different approach to application state: separating state transitions, indexed signals and effect orchestration from the UI. Governors isolate state and its workflows. A central dispatcher coordinates execution and publication, while React remains responsible for rendering. The goal is to make complex workflows easier to reason about, inspect and evolve.</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3,1fr)' }, gap: 2, mt: 4 }}>
              {[
                ['01', 'Explicit state', 'Keep transitions and signals visible within isolated Governors.'],
                ['02', 'Orchestration', 'Coordinate ordered effects and explicitly declared parallel execution.'],
                ['03', 'UI independence', 'Connect the engine to React through a dedicated bridge.']
              ].map(([n, t, d]) => (
                <Box key={n} sx={panel}>
                  <Typography variant="caption" color="text.secondary">{n}</Typography>
                  <Typography component="h3" fontWeight={700} fontSize={21} mt={2}>{t}</Typography>
                  <Typography color="text.secondary" mt={1}>{d}</Typography>
                </Box>
              ))}
            </Box>
          </Box>
          <Box component="section" id="install" sx={{ ...section, borderTop: '1px solid #eaeaea' }}>
            <Typography variant="overline" color="text.secondary">02 / Packages</Typography>
            <Typography component="h2" sx={heading}>Start experimenting.</Typography>
            <Typography color="text.secondary" mt={1}>Both packages are published as an alpha. APIs may change; production stability is not yet established.</Typography>
            <Box sx={{ bgcolor: '#111', color: '#fff', borderRadius: 2, p: 2.5, mt: 3, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
              <Box component="code" sx={{ overflowWrap: 'anywhere', fontSize: 14 }}>{command}</Box>
              <Button onClick={copy} variant="outlined" sx={{ color: 'white', borderColor: '#777' }}>Copy</Button>
              {copyStatus && <Typography role="status" variant="caption">{copyStatus}</Typography>}
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2, mt: 3 }}>
              {packages.map(p => (
                <Box key={p.name} sx={panel}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" useFlexGap flexWrap="wrap">
                    <Typography component="h3" fontWeight={700} fontSize={20}>{p.name}</Typography><Chip size="small" label={p.size} variant="outlined" />
                  </Stack>
                  <Typography variant="body2" color="text.secondary" mt={1}>0.1.0-alpha.1 · compressed package</Typography>
                  <Typography mt={2} color="text.secondary">{p.desc}</Typography>
                  <Button href={p.url} target="_blank" rel="noopener noreferrer" sx={{ mt: 2, px: 0 }}>View on npm ↗</Button>
                </Box>
              ))}
            </Box>
          </Box>
          <Box component="section" id="tools" sx={{ ...section, borderTop: '1px solid #eaeaea' }}>
            <Typography variant="overline" color="text.secondary">03 / Roadmap</Typography>
            <Typography component="h2" sx={heading}>Built in the open.</Typography>
            <Stack mt={3}>
              {tools.map(([name, status, desc]) => (
                <Box key={name} sx={{ borderBottom: '1px solid #eaeaea', py: 2.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                  <Box><Typography fontWeight={700}>{name}</Typography><Typography variant="body2" color="text.secondary">{desc}</Typography></Box>
                  <Chip size="small" variant="outlined" label={status} />
                </Box>
              ))}
            </Stack>
          </Box>
          <Box component="section" id="examples" sx={section}>
            <Typography variant="overline" color="text.secondary">04 / Real-world examples</Typography>
            <Typography component="h2" sx={heading}>From engine to application.</Typography>
            <Box sx={{ ...panel, mt: 3, p: { xs: 3, md: 4 }, bgcolor: '#fafafa' }}>
              <Chip size="small" label="Under construction" variant="outlined" />
              <Typography component="h3" fontSize={28} fontWeight={700} mt={2}>Pizzería Don Rémolo</Typography>
              <Typography color="text.secondary" mt={1} mb={2}>A planned demonstration application for evaluating nanoState in a practical online ordering workflow.</Typography>
              <Button variant="contained" onClick={() => setOpen(true)}>Explore project ↗</Button>
            </Box>
          </Box>
          <Box component="section" sx={{ ...section, borderTop: '1px solid #eaeaea', textAlign: 'center' }}>
            <Typography component="h2" sx={heading}>Help shape nanoState.</Typography>
            <Typography color="text.secondary" mt={2}>Try the alpha, challenge its assumptions and share your feedback with the project maintainer.</Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="center" mt={3}>
              <Button href={repository} variant="outlined">View source on GitHub ↗</Button>
              <Button href={repository + '/issues'} variant="contained">Share feedback ↗</Button>
            </Stack>
          </Box>
        </Container>
      </Box>
      <Box component="footer" sx={{ borderTop: '1px solid #eaeaea', py: 4 }}>
        <Container maxWidth="lg">
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={2}>
            <Typography variant="body2" fontWeight={700}>nanoState © 2026</Typography>
            <Typography variant="body2" color="text.secondary">Independent open-source project · MIT</Typography>
            <Typography component="a" href="#top" variant="body2">Back to top ↑</Typography>
          </Stack>
        </Container>
      </Box>
      <Dialog open={open} onClose={() => setOpen(false)} aria-labelledby="demo-title">
        <DialogTitle id="demo-title">Pizzería Don Rémolo</DialogTitle>
        <DialogContent><Typography color="text.secondary">This demonstration is currently under construction. The project will be linked here once it is publicly available.</Typography></DialogContent>
        <DialogActions><Button onClick={() => setOpen(false)} autoFocus>Close</Button></DialogActions>
      </Dialog>
    </ThemeProvider>
  );
}
