// Editable project format. No code from a project is executed here.
export const emptyProject = () => ({version:1, governors:[]});
export const newGovernor = name => ({name,states:[]});
export const newState = name => ({name,kind:'unclassified',initial:'null',signals:[],parallel:[]});
export const newSignal = name => ({name,code:'',children:[],writes:[],emit:null});
const kinds = ['transaction','common','consequence','unclassified'];
const reserved = new Set(('await break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof let new null return super switch this throw true try typeof var void while with yield implements interface package private protected public static arguments eval state govern context').split(' '));
const identifier = name => typeof name === 'string' && /^[A-Za-z_$][\w$]*$/.test(name) && !reserved.has(name);
const check = (condition,message) => {if (!condition) throw new Error(message);};
const list = value => Array.isArray(value);
const text = value => typeof value === 'string';
const unique = values => new Set(values).size === values.length;
const literal = value => {
  check(text(value),'Initial value must be JSON text');
  return JSON.stringify(JSON.parse(value));
};
export const validate = project => {
  check(project?.version === 1 && list(project.governors),'Invalid project version');
  check(unique(project.governors.map(g=>g.name)),'Duplicate Governor');
  for (const g of project.governors) {
    check(identifier(g.name) && list(g.states),'Invalid Governor');
    const names = g.states.map(s=>s.name);
    check(unique(names),'Duplicate state');
    for (const s of g.states) {
      check(identifier(s.name) && kinds.includes(s.kind),'Invalid state: '+s.name);
      literal(s.initial);
      check(list(s.signals) && list(s.parallel),'Invalid signal list');
      const verifySignal = (signal, child = false) => {
        check(text(signal.name) && signal.name.trim() && text(signal.code) && list(signal.children) && list(signal.writes),'Invalid signal');
        check(!child || !signal.children.length,'Only one internal level allowed');
        for (const w of signal.writes) {
          check(names.includes(w.target) && text(w.expression) && w.expression.trim(),'Invalid write target or expression');
          check(w.mode === 'silent' || w.mode === 'all' || (w.mode === 'until' && Number.isInteger(w.until) && w.until >= 0 && w.until < g.states.find(t=>t.name===w.target).signals.length),'Invalid propagation');
        }
        check(signal.emit === null || (list(signal.emit) && signal.emit.every(n=>names.includes(n))),'Invalid emission');
        for (const inner of signal.children) verifySignal(inner,true);
      };
      for (const signal of s.signals) verifySignal(signal);
      const occupied = new Set();
      for (const group of s.parallel) {
        check(list(group.indices) && group.indices.length>=2 && text(group.priority),'Invalid Parallel');
        for (const [offset,index] of group.indices.entries()) {
          check(Number.isInteger(index) && index>=0 && index<s.signals.length && !occupied.has(index) && (!offset || index===group.indices[offset-1]+1),'Parallel indices must be consecutive and disjoint');
          occupied.add(index);
          const signal=s.signals[index];
          for(const branch of [signal,...signal.children]){
            check(branch.emit===null && branch.writes.every(w=>w.mode==='silent'),'Parallel only permits silent writes and no emit');
          }
        }
      }
    }
  }
  return project;
};
const quote = JSON.stringify;
export const generateSignal = (state,signal,index,end=false) => {
  const lines = [];
  if(signal.code.trim()) lines.push(...signal.code.split('\n'));
  for(const w of signal.writes){
    const mode=w.mode==='until'?'until: '+w.until:w.mode+': true';
    lines.push('await context.set('+w.target+', '+w.expression+', { '+mode+' });');
  }
  if(signal.emit!==null) lines.push('context.emit('+signal.emit.join(', ')+');');
  return state+'.signal('+quote(index)+', '+quote(signal.name)+', async context => {\n'+lines.map(line=>'  '+line).join('\n')+'\n}'+(end?', { end: true }':'')+');';
};
export const generateGovernor = g => {
  const lines = g.states.flatMap(s=>['/** @nanoState '+s.kind+' */','const '+s.name+' = state<'+typeOf(s.initial)+'>('+quote(s.name)+', '+literal(s.initial)+');']);
  for(const s of g.states){
    for(const [index,signal] of s.signals.entries()){
      lines.push(generateSignal(s.name,signal,index));
      for(const [i,child] of signal.children.entries()) lines.push(generateSignal(s.name,child,index+'.'+i,i===signal.children.length-1));
    }
    for(const group of s.parallel) lines.push(s.name+'.parallel('+quote(group.indices)+(group.priority.trim()?', { Priority: ({ state, candidates }) => {\n'+group.priority+'\n} }':'')+');');
  }
  lines.push('return { '+g.states.map(s=>s.name).join(', ')+' };');
  return "import { govern } from '@nanostate/core';\n\nexport const "+g.name+" = govern("+quote(g.name)+", ({ state }) => {\n"+lines.map(line=>line.split('\n').map(part=>'  '+part).join('\n')).join('\n\n')+"\n});\n";
};
const typeOf = initial => {
  const value=JSON.parse(initial);
  return value===null || typeof value==='object'?'unknown':typeof value;
};
export const generate = project => {
  validate(project);
  return project.governors.map(g=>({name:g.name+'.ts',code:generateGovernor(g)}));
};
export const removeSignal = (state,index) => {
  state.signals.splice(index,1);
  state.parallel=state.parallel.filter(g=>!g.indices.includes(index)).map(g=>({...g,indices:g.indices.map(i=>i>index?i-1:i)}));
};
