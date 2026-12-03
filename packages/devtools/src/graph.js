// Vista SVG: una fila por señal, un destino por transición.
export const renderGraph = (document, parent, governor, state, selectState) => {
  const ns = 'http://www.w3.org/2000/svg';
  const colors = {transaction:'#60a5fa', common:'#facc15', consequence:'#4ade80', unclassified:'#94a3b8'};
  const svgElement = (tag, attrs, text) => {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (label, action, host) => {
    const node = document.createElement('button');
    node.textContent = label;
    node.addEventListener('click', action);
    host.append(node);
    return node;
  };
  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  parent.append(toolbar);
  const viewport = document.createElement('div');
  viewport.className = 'graph-viewport';
  parent.append(viewport);
  const svg = svgElement('svg', {role:'img', 'aria-label':'Possible propagation graph'});
  viewport.append(svg);
  let height = 170;
  for (const signal of state.signals) height += Math.max(90, signal.transitions.length * 72 + 20);
  const width = 820;
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  let zoom = 1;
  const resize = () => {
    svg.setAttribute('width', width * zoom);
    svg.setAttribute('height', height * zoom);
  };
  const zoomBy = delta => { zoom = Math.max(.5, Math.min(2.5, zoom + delta)); resize(); };
  button('−', () => zoomBy(-.25), toolbar);
  button('+', () => zoomBy(.25), toolbar);
  button('Restablecer', () => { zoom = 1; resize(); viewport.scrollLeft = 0; viewport.scrollTop = 0; }, toolbar);
  resize();
  let drag = null;
  viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('[data-state]')) return;
    drag = {x:event.clientX, y:event.clientY, left:viewport.scrollLeft, top:viewport.scrollTop};
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove', event => {
    if (!drag) return;
    viewport.scrollLeft = drag.left - event.clientX + drag.x;
    viewport.scrollTop = drag.top - event.clientY + drag.y;
  });
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    viewport.addEventListener(name, () => { drag = null; });
  }

  const defs = svgElement('defs', {});
  const marker = svgElement('marker', {id:'arrow', markerWidth:8, markerHeight:8, refX:7, refY:4, orient:'auto'});
  marker.append(svgElement('path', {d:'M0 0 L8 4 L0 8 Z', fill:'#94a3b8'}));
  defs.append(marker);
  svg.append(defs);
  const line = (d, dashed = false) => svg.append(svgElement('path', {
    d, fill:'none', stroke:'#94a3b8', 'stroke-width':1.5,
    'stroke-dasharray':dashed ? '5 4' : 'none', 'marker-end':'url(#arrow)'
  }));
  const node = (x, y, title, subtitle, color, targetId) => {
    const group = svgElement('g', {});
    group.append(svgElement('rect', {x,y,width:250,height:52,rx:8,fill:'#172131',stroke:color}));
    group.append(svgElement('text', {x:x+12,y:y+21,fill:'#e2e8f0','font-size':14}, title.length > 29 ? title.slice(0,26)+'…' : title));
    group.append(svgElement('text', {x:x+12,y:y+40,fill:color,'font-size':11}, subtitle));
    group.append(svgElement('title', {}, title + ' · ' + subtitle));
    if (targetId) {
      group.setAttribute('data-state', targetId);
      group.setAttribute('role','button');
      group.setAttribute('tabindex','0');
      group.setAttribute('aria-label',title);
      group.addEventListener('click', () => selectState(targetId));
      group.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectState(targetId); }
      });
    }
    svg.append(group);
  };
  node(20, 12, governor.name, 'Governor', '#a5b4fc');
  line('M145 64 V84');
  node(20, 84, state.name, state.kind, colors[state.kind] ?? colors.unclassified);
  let y = 164;
  let previousBottom = 136;
  for (const signal of state.signals) {
    line('M145 '+previousBottom+' V'+y);
    node(20,y,'['+(signal.index ?? '?')+'] '+signal.name,'Signal', '#a5b4fc');
    previousBottom = y+52;
    signal.transitions.forEach((transition, index) => {
      const target = governor.states.find(item => item.id === transition.targetStateId);
      const targetY = y + index*72;
      line('M270 '+(y+26)+' H340 V'+(targetY+26)+' H490', true);
      svg.append(svgElement('text',{x:350,y:targetY+18,fill:'#a5b4c7','font-size':11},transition.propagation.mode+' · '+transition.phase));
      node(490,targetY,transition.target,target?.kind ?? 'dynamic',colors[target?.kind] ?? colors.unclassified,transition.targetStateId);
    });
    y += Math.max(90, signal.transitions.length*72+20);
  }
};
