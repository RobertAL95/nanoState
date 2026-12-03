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
article { border:1px solid #475569; padding:14px; margin:12px 0; border-radius:8px; }
small, .muted { color:#a5b4c7; } .dynamic { color:#fbbf24; } p { overflow-wrap:anywhere; }
details { margin:12px 0; } summary { cursor:pointer; font-weight:bold; }
@media(max-width:680px) { main { display:block; } aside { border-right:0; border-bottom:1px solid #334155; } }
</style>
</head>
<body>
<header><h1>nanoState / Inspector</h1><small>Arquitectura estática · relaciones posibles, no ejecuciones reales</small><p id="status" role="status">Cargando manifiesto…</p></header>
<main><aside id="tree"></aside><section id="detail"><p>Selecciona un estado.</p></section></main>
<script type="module" src="/inspector.js"></script>
</body></html>`;

export const inspectorScript = () => `
const tree = document.getElementById('tree');
const detail = document.getElementById('detail');
const statusElement = document.getElementById('status');
let selected = null;
let previous = '';

const element = (tag, text, parent, className) => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
};

const formatLocation = item => item.location.file + ':' + item.location.line + ':' + item.location.column;
const showTransition = (transition, parent) => {
  const p = transition.propagation;
  element('p', '→ ' + transition.target + ' · ' + transition.phase, parent);
  element('small', p.mode + ' | until: ' + (p.until ?? '—') + ' | repeat: ' + (p.repeat ?? '?') + ' | blocking: ' + (p.blocking ?? '?') + ' | yieldEvery: ' + (p.yieldEvery ?? '?'), parent);
  if (p.resolution === 'dynamic' || !transition.targetStateId) element('p', 'Resolución estática incompleta', parent, 'dynamic');
  element('p', formatLocation(transition), parent, 'muted');
};

const showState = (governor, state) => {
  selected = state.id;
  detail.replaceChildren();
  element('h2', governor.name + ' / ' + state.name, detail);
  element('p', state.kind + ' · ' + formatLocation(state), detail, 'muted');
  if (!state.signals.length) element('p', 'Sin señales identificadas.', detail);
  for (const signal of state.signals) {
    const card = element('article', '', detail);
    element('h3', '[' + (signal.index ?? '?') + '] ' + signal.name, card);
    element('small', formatLocation(signal), card);
    for (const transition of signal.transitions) showTransition(transition, card);
    if (signal.resolution === 'dynamic') element('p', 'Declaración dinámica', card, 'dynamic');
  }
};

const render = manifest => {
  tree.replaceChildren();
  let current = null;
  element('h2', 'Governors (' + manifest.governors.length + ')', tree);
  for (const governor of manifest.governors) {
    const group = element('details', '', tree);
    group.open = true;
    element('summary', governor.name, group);
    element('small', formatLocation(governor), group);
    for (const state of governor.states) {
      const button = element('button', state.name + ' · ' + state.kind, group, 'state');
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
