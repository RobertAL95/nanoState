import { renderGraph } from './graph.js';

// El HTML no incorpora código fuente ni JSON ejecutable del proyecto.
export const inspectorHtml = () => `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>nanoState Inspector</title>
<style>
:root { color-scheme: dark; font-family: system-ui,sans-serif; background: #10151e; color: #e2e8f0; }
body { margin:0; } header { padding:20px 28px; border-bottom:1px solid #334155; }
h1 { font-size:22px; margin:0 0 8px; } h2 { font-size:17px; }
main { display:grid; grid-template-columns:minmax(230px, 28%) 1fr; min-height:80vh; }
aside, section { padding:20px; } aside { border-right:1px solid #334155; }
button { font:inherit; color:inherit; background:#1e293b; border:1px solid #475569; border-radius:6px; padding:8px; text-align:left; cursor:pointer; }
button:hover, button:focus { border-color:#a5b4fc; } .state { display:block; width:100%; margin:6px 0; }
article.internal { margin-left:24px; border-left:3px solid #818cf8; }
article.parallel { border-color:#2dd4bf; }
.emission { color:#facc15; }
article { border:1px solid #475569; padding:14px; margin:12px 0; border-radius:8px; }
.toolbar { display:flex; flex-wrap:wrap; gap:8px; margin:14px 0; }
.search { box-sizing:border-box; width:100%; padding:10px; border-radius:6px; border:1px solid #475569; background:#172131; color:inherit; }
.transaction { border-left:4px solid #60a5fa; } .common { border-left:4px solid #facc15; } .consequence { border-left:4px solid #4ade80; }
button[aria-pressed="true"] { background:#344461; border-color:#a5b4fc; }
.graph-viewport { overflow:auto; max-height:65vh; border:1px solid #334155; border-radius:8px; touch-action:none; cursor:grab; }
.graph-viewport [data-state] { cursor:pointer; }
.graph-viewport svg { display:block; }
pre { overflow:auto; white-space:pre; padding:16px; background:#0b1019; border:1px solid #334155; border-radius:8px; }
small, .muted { color:#a5b4c7; } .dynamic { color:#fbbf24; } p { overflow-wrap:anywhere; }
details { margin:12px 0; } summary { cursor:pointer; font-weight:bold; }
@media(max-width:680px) { main { display:block; } aside { border-right:0; border-bottom:1px solid #334155; } }
</style>
</head>
<body>
<header><h1>nanoState / Inspector</h1><small>Arquitectura estática · relaciones posibles, no ejecuciones reales</small><p id="status" role="status">Cargando manifiesto…</p></header>
<main><aside><input id="search" class="search" type="search" placeholder="Buscar Governor, estado o señal" aria-label="Buscar"><div id="tree"></div></aside><section id="detail"><p>Selecciona un estado.</p></section></main>
<script type="module" src="/inspector.js"></script>
</body></html>`;

export const inspectorScript = () => 'const renderGraph = ' + renderGraph.toString() + ';\n' + `
const tree = document.getElementById('tree');
const detail = document.getElementById('detail');
const statusElement = document.getElementById('status');
let selected = null;
let previous = '';
let manifest = null;
let view = 'Explorer';
let query = '';
let sourceRequest = 0;
const search = document.getElementById('search');

const element = (tag, text, parent, className) => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
};

const action = (label, parent, callback) => {
  const button = element('button', label, parent);
  button.addEventListener('click', callback);
  return button;
};

const selectState = id => {
  for (const governor of manifest.governors) {
    const state = governor.states.find(item => item.id === id);
    if (state) { showState(governor, state); return; }
  }
};

const showSource = (state, parent) => {
  element('p', 'Los fragmentos se solicitan únicamente al seleccionar una señal. Pueden contener información sensible.', parent, 'muted');
  const output = element('div', '', parent);
  for (const signal of state.signals) {
    action('[' + (signal.index ?? '?') + '] ' + signal.name, parent, async () => {
      const request = ++sourceRequest;
      output.replaceChildren();
      element('p', 'Cargando fragmento…', output);
      try {
        const response = await fetch('/source?id=' + encodeURIComponent(signal.id), {cache:'no-store'});
        if (request !== sourceRequest) return;
        if (response.status === 403) throw new Error('Reinicia el inspector con --source para habilitar esta vista.');
        if (!response.ok) throw new Error('Fragmento no disponible. Actualiza el manifiesto.');
        const result = await response.json();
        if (request !== sourceRequest) return;
        output.replaceChildren();
        element('p', formatLocation(result), output, 'muted');
        element('pre', result.text, output);
        if (result.truncated) element('p', 'Fragmento truncado.', output, 'dynamic');
      } catch (error) {
        if (request !== sourceRequest) return;
        output.replaceChildren();
        element('p', error.message, output, 'dynamic');
      }
    });
  }
};

const formatLocation = item => item.location.file + ':' + item.location.line + ':' + item.location.column;
const showTransition = (transition, parent) => {
  const p = transition.propagation;
  if (transition.targetStateId) action('→ ' + transition.target + ' · ' + transition.phase, parent, () => selectState(transition.targetStateId));
  else element('p', '→ ' + transition.target + ' · ' + transition.phase, parent);
  element('small', p.mode + ' | until: ' + (p.until ?? '—') + ' | repeat: ' + (p.repeat ?? '?') + ' | blocking: ' + (p.blocking ?? '?') + ' | yieldEvery: ' + (p.yieldEvery ?? '?'), parent);
  if (p.resolution === 'dynamic' || !transition.targetStateId) element('p', 'Resolución estática incompleta', parent, 'dynamic');
  element('p', formatLocation(transition), parent, 'muted');
};

const showState = (governor, state) => {
  selected = state.id;
  sourceRequest += 1;
  detail.replaceChildren();
  element('h2', governor.name + ' / ' + state.name, detail);
  element('p', state.kind + ' · ' + formatLocation(state), detail, 'muted');
  const toolbar = element('div', '', detail, 'toolbar');
  for (const name of ['Explorer', 'Graph', 'Source']) {
    const button = action(name, toolbar, () => { view = name; showState(governor, state); });
    button.setAttribute('aria-pressed', String(view === name));
  }
  if (view === 'Graph') { renderGraph(document, detail, governor, state, selectState); return; }
  if (view === 'Source') { showSource(state, detail); return; }
  element('p', 'Publicación final: solo al completar correctamente el ciclo. Las emisiones explícitas pueden adelantarla.', detail, 'muted');
  for (const group of state.parallel ?? []) {
    const card = element('article', '', detail, 'parallel');
    element('h3', 'Parallel [' + group.indices.map(index => index ?? '?').join(', ') + ']', card);
    element('p', 'Conflictos: ' + group.conflictPolicy, card);
    element('small', formatLocation(group), card);
    if (group.resolution === 'dynamic') element('p', 'Bloque no resuelto', card, 'dynamic');
  }
  if (!state.signals.length) element('p', 'Sin señales identificadas.', detail);
  for (const signal of state.signals) {
    const card = element('article', '', detail, signal.parentIndex != null ? 'internal' : undefined);
    element('h3', '[' + (signal.index ?? '?') + '] ' + signal.name + (signal.end === true ? ' · END' : ''), card);
    if (signal.parentIndex != null) element('p', 'Interna de señal ' + signal.parentIndex + ' · se ejecuta antes del efecto padre', card, 'muted');
    element('small', formatLocation(signal), card);
    for (const transition of signal.transitions) showTransition(transition, card);
    for (const emission of signal.emissions ?? []) {
      element('p', 'emit() · ' + emission.phase, card, 'emission');
      if (emission.mode === 'all-pending') element('p', 'Todos los cambios pendientes', card);
      for (const [index, target] of emission.targets.entries()) {
        const label = (index+1) + '. ' + (target.name ?? 'Destino dinámico');
        if (target.stateId) action(label, card, () => selectState(target.stateId));
        else element('p', label, card, 'dynamic');
      }
      element('small', formatLocation(emission), card);
    }
    if (signal.resolution === 'dynamic') element('p', 'Declaración dinámica', card, 'dynamic');
  }
};

const render = nextManifest => {
  manifest = nextManifest;
  tree.replaceChildren();
  let current = null;
  element('h2', 'Governors (' + manifest.governors.length + ')', tree);
  for (const governor of manifest.governors) {
    const states = governor.states.filter(state => !query || [governor.name, state.name, state.kind, ...state.signals.flatMap(signal => [signal.name, String(signal.index ?? '')]), ...(state.parallel ?? []).map(group => group.conflictPolicy)].some(name => name.toLowerCase().includes(query)));
    if (query && !states.length && !governor.name.toLowerCase().includes(query)) continue;
    const group = element('details', '', tree);
    group.open = true;
    element('summary', governor.name, group);
    element('small', formatLocation(governor), group);
    for (const state of states) {
      const button = element('button', state.name + ' · ' + state.kind, group, 'state ' + state.kind);
      button.addEventListener('click', () => showState(governor, state));
      if (state.id === selected) current = {governor, state};
    }
  }
  const external = element('button', 'Transiciones externas (' + manifest.externalTransitions.length + ')', tree, 'state');
  external.addEventListener('click', () => {
    selected = null;
    detail.replaceChildren();
    element('h2', 'Transiciones externas', detail);
    for (const transition of manifest.externalTransitions) showTransition(transition, detail);
  });
  const diagnostics = element('details', '', tree);
  element('summary', 'Diagnósticos (' + manifest.diagnostics.length + ')', diagnostics);
  for (const warning of manifest.diagnostics) element('p', warning.code + ' · ' + warning.message + ' · ' + formatLocation(warning), diagnostics, 'dynamic');
  if (query) return;
  if (current) showState(current.governor, current.state);
  else if (!selected && manifest.governors.some(governor => governor.states.length)) {
    const governor = manifest.governors.find(governor => governor.states.length);
    showState(governor, governor.states[0]);
  }
  else if (selected) {
    selected = null;
    detail.replaceChildren();
    element('p', 'El estado seleccionado cambió. Selecciona otro.', detail);
  }
};

search.addEventListener('input', () => {
  query = search.value.trim().toLowerCase();
  if (manifest) render(manifest);
});

const refresh = async () => {
  try {
    const response = await fetch('/manifest.json', {cache:'no-store'});
    if (!response.ok) throw new Error('No se pudo leer el manifiesto');
    const text = await response.text();
    if (text !== previous) {
      render(JSON.parse(text));
      previous = text;
    }
    statusElement.textContent = 'Actualizado · ' + new Date().toLocaleTimeString();
  } catch (error) {
    console.error('nanoState Inspector:', error);
    statusElement.textContent = 'No se pudo actualizar el manifiesto: ' + error.message;
  } finally {
    setTimeout(refresh, 2000);
  }
};
refresh();
`;
