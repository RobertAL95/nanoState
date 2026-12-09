import {govern} from '../dist/index.js';
import {performance} from 'node:perf_hooks';
import {writeFileSync,mkdirSync} from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
const plain=govern('BenchPlain',({state})=>({count:state('count',0)}));
let effects=0;
const signals=govern('BenchSignals',({state})=>{
 const count=state('count',0);
 for(let i=0;i<3;i++)count.signal(i,'effect'+i,()=>{effects++;});
 return {count};
});
async function writes(n,mode,subscribers=0){
 const instance=(mode==='signals'?signals:plain).instantiate(),count=instance.states.count;
 let notifications=0;const unsubs=Array.from({length:subscribers},()=>count.subscribe(()=>notifications++));
 const before=effects;
 try{
  for(let i=1;i<=n;i++){const r=await count.set(i,mode==='signals'?{all:true,blocking:true}:{silent:true});assert.equal(r.status,mode==='signals'?'completed':'silent');}
  assert.equal(count.getSnapshot(),n);
  assert.equal(notifications,n*subscribers);
  if(mode==='signals')assert.equal(effects-before,n*3);
 }finally{for(const u of unsubs)u();instance.dispose();}
}
async function lifecycle(n){for(let i=0;i<n;i++){const x=plain.instantiate();x.dispose();}}
async function concurrent(n){
 const x=signals.instantiate();
 try{const promises=Array.from({length:n},(_,i)=>x.states.count.set(i+1,{all:true,blocking:true}));const results=await Promise.all(promises);assert.ok(results.every(r=>r.status==='completed'));assert.equal(x.states.count.getSnapshot(),n);}
 finally{x.dispose();}
}
const cases=[
 ['silent writes',100000,n=>writes(n,'silent')],
 ['three-signal chains',100000,n=>writes(n,'signals')],
 ['writes with ten subscribers',10000,n=>writes(n,'silent',10)],
 ['governor lifecycle',10000,lifecycle],
 ['concurrent queued chains',1000,concurrent]
];
const results=[];
for(const [name,n,run] of cases){
 await run(Math.min(n,100));
 const samples=[];
 for(let i=0;i<5;i++){
  global.gc?.();const before=process.memoryUsage();const t=performance.now();
  await run(n);const durationMs=performance.now()-t;
  global.gc?.();const after=process.memoryUsage();
  samples.push({durationMs,operationsPerSecond:n/(durationMs/1000),heapDeltaBytes:after.heapUsed-before.heapUsed,rssBytes:after.rss});
 }
 const sorted=samples.map(x=>x.durationMs).sort((a,b)=>a-b);
 results.push({name,operations:n,medianMs:sorted[2],medianOpsPerSecond:n/(sorted[2]/1000),samples});
}
const report={timestamp:new Date().toISOString(),node:process.version,cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length,ramBytes:os.totalmem(),platform:os.platform(),gcExposed:typeof global.gc==='function',notes:'Five runs per scenario after warmup. Includes assertions and async overhead. Heap deltas are not proof of absence of leaks.',results};
mkdirSync('benchmark-results',{recursive:true});writeFileSync('benchmark-results/core.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
