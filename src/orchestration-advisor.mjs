// Opt-in, non-executing advisor for Antigravity's native agent modes.
import { getModelProfile } from './tokens.mjs';

const ALLOWED=new Set(['/swarm','/teamwork','/boost','/run-workflow','/compact','/browser','@subagent']);
const SURFACES=new Set(['app','cli','ide','unknown']);
export const NATIVE_CAPABILITY_REGISTRY=Object.freeze({
  'single-agent':{surfaces:['app','cli','ide'],paid_only:false,direct_mcp:false,invocation:'default'},
  '/boost':{surfaces:['app','cli','ide'],paid_only:true,direct_mcp:false,invocation:'/boost <task>'},
  '/swarm':{surfaces:['app','cli'],paid_only:true,direct_mcp:false,invocation:'/swarm <task>'},
  '/teamwork':{surfaces:['app','cli','ide'],paid_only:true,direct_mcp:false,invocation:'/teamwork <task>'},
  '/run-workflow':{surfaces:['app','cli'],paid_only:false,direct_mcp:false,invocation:'run_workflow'},
  '/compact':{surfaces:['app','cli'],paid_only:false,direct_mcp:false,invocation:'/compact [focus]'},
  '/browser':{surfaces:['app','cli','ide'],paid_only:false,direct_mcp:false,invocation:'/browser <task>'},
  '@subagent':{surfaces:['app','cli','ide'],paid_only:false,direct_mcp:false,invocation:'invoke_subagent'}
});

const isArr=v=>Array.isArray(v)&&v.length<=30&&v.every(x=>typeof x==='string'&&x.length<=120);
export function adviseOrchestration(task={}){
 if(!task||typeof task!=='object'||Array.isArray(task))throw new Error('Provide a task description object');
 const work=task.workstreams??[];
 if(!isArr(work))throw new Error('workstreams must be <=30 strings');
 const listed=task.available_commands??[];
 if(!isArr(listed)||listed.some(x=>!ALLOWED.has(x)))throw new Error('Invalid available_commands');
 const surface=SURFACES.has(task.surface)?task.surface:'unknown';
 const tier=['free','pro','ultra','paid-other','unknown'].includes(task.tier)?task.tier:'unknown';
 const supported=new Set(listed);
 const paid=tier==='pro'||tier==='ultra'||tier==='paid-other';
 const pro=tier==='pro'||tier==='ultra';
 const surfaceOk=cmd=>surface==='unknown'||(NATIVE_CAPABILITY_REGISTRY[cmd]?.surfaces||[]).includes(surface);
 const can=x=>supported.has(x)&&surfaceOk(x)&&(x==='@subagent'||x==='/run-workflow'||x==='/compact'||x==='/browser'||paid&&(x!=='/swarm'||pro));
 const ownership=['independent','shared','unknown'].includes(task.file_ownership)?task.file_ownership:'unknown';
 const independent=work.length>=2&&task.dependencies==='low'&&ownership==='independent';
 const long=Number.isInteger(task.milestones)&&task.milestones>=2&&task.long_horizon===true;

 let suggested='single-agent',profile='minimal',why='A single agent avoids parallel coordination overhead for uncertain or tightly coupled work';
 const rejected=[];
 if(task.context_saturated===true){
   if(can('/compact')){suggested='/compact';profile='standard';why='Conversation context is saturated and /compact is supported on this surface';}
   else rejected.push({command:'/compact',reason:'Not available or unsupported on current surface'});
 }else if(long&&independent&&can('/teamwork')){
   suggested='/teamwork';profile='intensive';why='Multiple milestones benefit from dedicated roles and independent audit gates';
 }else if(task.repeatable_batch===true&&can('/run-workflow')){
   suggested='/run-workflow';profile='advanced';why='Repeatable multi-stage or batch operations fit deterministic workflow orchestration';
 }else if(independent&&can('/swarm')){
   suggested='/swarm';profile='intensive';why='Independent workstreams can be divided among named workers and a verifier';
 }else if(task.hard_reasoning===true&&can('/boost')){
   suggested='/boost';profile='intensive';why='A hard tightly coupled problem may benefit from iterative challenger verification';
 }else if(task.ui_verification===true&&can('/browser')){
   suggested='/browser';profile='standard';why='Visual/UI verification is best delegated to the native browser agent';
 }else if(independent&&can('@subagent')){
   suggested='@subagent';profile='advanced';why='Delegate one scoped workstream for focused help, keeping primary agent in control';
 }
 if(suggested==='single-agent'&&(work.length>=2||task.hard_reasoning)){
   profile=task.hard_reasoning?'advanced':'standard';
   rejected.push({command:'parallel/paid-modes',reason:'Unavailable on surface/plan or coupling/ownership does not justify coordination overhead'});
 }

 const modelProfile=task.model?getModelProfile(task.model):null;
 const subagentCap=modelProfile?modelProfile.recommended_subagent_cap:3;
 const maxWorkers=suggested==='single-agent'||suggested==='/compact'?0:Math.min(Math.max(1,work.length||1),subagentCap);

 return {
  status:'recommendation-only',
  recommended:suggested,
  profile,
  rationale:why,
  rejected_alternatives:rejected,
  surface,
  task_summary:{workstreams:work.length,dependencies:task.dependencies||'unknown',file_ownership:ownership,milestones:Number.isInteger(task.milestones)?task.milestones:null},
  plan_tier:tier,
  subagent_budget:{
   max_parallel_workers:maxWorkers,
   max_tool_steps_per_worker:12,
   straggler_cutoff_policy:'drop_stalled_worker_and_synthesize_partial',
   require_primary_quotes:true
  },
  explicit_capabilities:[...supported],
  user_approval_required:true,
  automatic_worker_launch:false,
  cautions:['File ownership and low coupling are user-declared, not independently verified','Do not launch multiple workers on overlapping files without a conflict-resolution plan','Every worker handoff requires named evidence before integration','Only commands explicitly reported available are considered','Free Tier does not imply paid /boost, /swarm or /teamwork access','Parallel workers can consume more tokens and quota than a single agent','MCP access may differ for Swarm workers; validate tools and permissions separately','PILAH does not replace native Antigravity coordination or worker evidence gates']
 };
}
