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
  // Cada unidad es una señal secuencial o un bloque concurrente.
  const groups = state.parallel ?? [];
  const used = new Set();
  const units = [];
  const main = state.signals.filter(signal => typeof signal.index === 'number');
  const rowsFor = signal => [
    ...state.signals.filter(child => child.parentIndex === signal.index),
    signal
  ];
  const rowsHeight = rows => rows.reduce((height, signal) =>
    height + Math.max(90, (signal.transitions.length + (signal.emissions ?? []).length) * 72 + 20), 0);
  for (const signal of main) {
    if (used.has(signal.id)) continue;
    const group = groups.find(item => item.resolution === 'resolved' && item.signalIds.includes(signal.id));
    const members = group ? group.signalIds.map(id => main.find(item => item.id === id)).filter(Boolean) : [signal];
    const branches = members.map(rowsFor);
    for (const rows of branches) for (const row of rows) used.add(row.id);
    units.push({group, branches, height: Math.max(...branches.map(rowsHeight)) + (group ? 90 : 0)});
  }
  const unresolved = state.signals.filter(signal => !used.has(signal.id));
  const height = 250 + units.reduce((sum, unit) => sum + unit.height, 0) + rowsHeight(unresolved);
  const width = Math.max(820, ...units.map(unit => unit.branches.length * 820));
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
  const drawRows = (rows, x, start) => {
    let y = start;
    let bottom = start;
    for (const signal of rows) {
      if (bottom !== y) line('M'+(x+145)+' '+bottom+' V'+y);
      const label = signal.parentIndex != null ? 'Internal · parent '+signal.parentIndex : 'Signal';
      node(x+20,y,'['+(signal.index ?? '?')+'] '+signal.name,label+(signal.end === true ? ' · END' : ''),signal.end === true ? '#4ade80' : '#a5b4fc');
      bottom = y+52;
    signal.transitions.forEach((transition, index) => {
      const target = governor.states.find(item => item.id === transition.targetStateId);
      const targetY = y + index*72;
      line('M'+(x+270)+' '+(y+26)+' H'+(x+340)+' V'+(targetY+26)+' H'+(x+490), true);
      svg.append(svgElement('text',{x:x+350,y:targetY+18,fill:'#a5b4c7','font-size':11},transition.propagation.mode+' · '+transition.phase));
      node(x+490,targetY,transition.target,target?.kind ?? 'dynamic',colors[target?.kind] ?? colors.unclassified,transition.targetStateId);
    });
      (signal.emissions ?? []).forEach((emission, index) => {
        const targetY = y + (signal.transitions.length+index)*72;
        line('M'+(x+270)+' '+(y+26)+' H'+(x+340)+' V'+(targetY+26)+' H'+(x+490), true);
        const names = emission.mode === 'all-pending' ? 'All pending' : emission.targets.map(target => target.name ?? '?').join(' → ');
        node(x+490,targetY,names,'emit() · '+emission.phase,'#facc15');
      });
      y += Math.max(90, (signal.transitions.length+(signal.emissions ?? []).length)*72+20);
    }
    return bottom;
  };
  let y = 164;
  let previousBottom = 136;
  for (const unit of units) {
    if (!unit.group) {
      line('M145 '+previousBottom+' V'+y);
      previousBottom = drawRows(unit.branches[0],0,y);
    } else {
      const groupWidth = unit.branches.length*820-20;
      svg.append(svgElement('rect',{x:8,y,width:groupWidth,height:unit.height-10,rx:10,fill:'#12302e','fill-opacity':.45,stroke:'#2dd4bf','stroke-dasharray':'6 4'}));
      svg.append(svgElement('text',{x:20,y:y+22,fill:'#5eead4','font-size':14},'Parallel · '+(unit.group.conflictPolicy === 'priority' ? 'Priority' : 'strict')));
      const split = y+38;
      const join = y+unit.height-25;
      line('M145 '+previousBottom+' V'+split);
      unit.branches.forEach((rows,index) => {
        const x = index*820;
        line('M145 '+split+' H'+(x+145)+' V'+(y+55));
        const bottom = drawRows(rows,x,y+55);
        line('M'+(x+145)+' '+bottom+' V'+join+' H145');
      });
      previousBottom = join;
    }
    y += unit.height;
  }
  if (unresolved.length) {
    svg.append(svgElement('text',{x:20,y:y+15,fill:'#facc15','font-size':13},'Unresolved declarations (not execution order)'));
    y += 28;
    drawRows(unresolved,0,y);
    y += rowsHeight(unresolved);
  }
  if (state.signals.length) {
    if (!unresolved.length) line('M145 '+previousBottom+' V'+y);
    node(20,y,'Final publication','Only on successful cycle','#4ade80');
  }
};
