import fs from 'node:fs';
import path from 'node:path';
import {safeFile,sha256,shouldIgnore,readSafeBytesFile} from './security.mjs';
import {gitChanges,gitHead} from './scanner.mjs';

const MAX_FILES=32;
const MAX_FILE_BYTES=64*1024;
const MAX_TOTAL_BYTES=512*1024;
const MAX_DIRECTIVES=400;
const INSTRUCTION_WARNING_LINES=40;
const INSTRUCTION_TIERS=new Set(['always_on','task_specific','reference']);
const SECRET=/(?:password|passwd|api[ _-]?key|token|cookie|authorization|private[_-]?key|secret)\s*[:=]|\bBearer\s+[A-Za-z0-9._~-]{8,}|\bgh[pousr]_[A-Za-z0-9]{10,}|\bsk-[A-Za-z0-9_-]{12,}|\bAKIA[0-9A-Z]{16}\b|\bnpm_[A-Za-z0-9]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;

function candidates(root){
 const priority=['AGENTS.md','CLAUDE.md','GEMINI.md','CONVENTIONS.md','.windsurfrules','.clinerules','.cursorrules',
  '.github/copilot-instructions.md','.claude/CLAUDE.md'];
 const found=new Set(priority);
 const directories=['.github/instructions','.cursor/rules','.claude/rules','.agents'];
 for(const dir of directories){
  let entries;try{entries=fs.readdirSync(path.join(root,dir),{withFileTypes:true})}catch{continue}
  for(const entry of entries){
   if(entry.isFile()&&!entry.isSymbolicLink()&&/\.(?:md|mdc|instructions\.md)$/i.test(entry.name))found.add(path.posix.join(dir,entry.name));
  }
 }
 let rootEntries=[];try{rootEntries=fs.readdirSync(root,{withFileTypes:true})}catch{}
 for(const entry of rootEntries){
  if(!entry.isDirectory()||entry.isSymbolicLink()||shouldIgnore(entry.name))continue;
  found.add(path.posix.join(entry.name,'AGENTS.md'));
 }
 const rest=[...found].filter(rel=>!priority.includes(rel)).sort();
 return [...priority.filter(rel=>found.has(rel)),...rest];
}
function normalize(line){
 return line.toLowerCase().replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replaceAll(String.fromCharCode(96),'').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
}
function parseDirectives(text,rel,remaining=MAX_DIRECTIVES){
 const out=[];let fenced=false;
 const lines=text.split(/\r?\n/);
 for(let i=0;i<lines.length&&out.length<remaining;i++){
  let line=lines[i].trim();
  if(/^\`\`\`|^~~~/.test(line)){fenced=!fenced;continue}
  if(fenced||!line||/^#{1,6}\s/.test(line)||/^<!--/.test(line))continue;
  line=line.replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+|\[[ xX]\]\s+)/,'').replace(/^>\s*/,'').trim();
  if(line.length<24||line.length>240)continue;
  if(!/^(?:always|never|must|should|prefer|avoid|do not|don't|use|run|keep|ensure|only|no)\b/i.test(line))continue;
  const key=normalize(line);
  if(key.length<20)continue;
  const redacted=SECRET.test(line);
  out.push({path:rel,line:i+1,key,redacted,text:redacted?'[redacted possible secret-bearing instruction]':line.slice(0,180)});
 }
 return out;
}
function classifyInstructionTier(content){
 const frontmatter=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content.slice(0,4096));
 if(!frontmatter)return {tier:'unclassified',source:'not_declared',invalid:false};
 const declaration=/^pilah_tier\s*:\s*([A-Za-z_-]+)\s*$/mi.exec(frontmatter[1]);
 if(!declaration)return {tier:'unclassified',source:'not_declared',invalid:false};
 const value=declaration[1].toLowerCase();
 if(!INSTRUCTION_TIERS.has(value))return {tier:'unclassified',source:'invalid_declaration',invalid:true};
 return {tier:value,source:'explicit_frontmatter',invalid:false};
}

function qualityScore(content,gitState,root){
 const lines=content.split(/\r?\n/);
 const nonEmpty=lines.filter(line=>line.trim());
 const commandSignal=/(?:\b(?:npm|pnpm|yarn|bun|composer|php artisan|pytest|python -m|go test|cargo test|make|docker compose|agy)\b|\b(?:test|build|lint|check|dev|start)\s+command\b)/i.test(content);
 const architectureSignal=/(?:architecture|project structure|directory structure|\bsrc\/|\bapp\/|\broutes\/|module boundaries|data flow)/i.test(content);
 const gotchaSignal=/(?:gotcha|pitfall|quirk|known issue|caveat|failure mode|avoid|do not|never)/i.test(content);
 const actionable=nonEmpty.filter(line=>/^(?:\s*(?:[-*+]\s+|\d+[.)]\s+))?(?:always|never|must|should|prefer|avoid|do not|don't|use|run|keep|ensure|only|no)\b/i.test(line.trim()));
 const commandScore=commandSignal?20:0;
 const architectureScore=architectureSignal?20:0;
 const conciseScore=nonEmpty.length<=80?15:nonEmpty.length<=160?12:nonEmpty.length<=260?8:4;
 const pathRefs=[...new Set((content.match(/\b(?:src|app|routes|tests|scripts|docs)\/[A-Za-z0-9_./-]+/g)||[]).filter(ref=>!/[?*]/.test(ref)))].slice(0,40);
 const stalePaths=pathRefs.filter(ref=>{try{return !fs.existsSync(safeFile(root,ref))}catch{return true}});
 const currencyScore=gitState==='changed_since_head'?5:stalePaths.length?Math.max(0,15-stalePaths.length*3):pathRefs.length?15:10;
 const actionabilityScore=nonEmpty.length?Math.round(15*Math.min(1,actionable.length/Math.max(2,nonEmpty.length*.12))):0;
 const score=commandScore+architectureScore+(gotchaSignal?15:0)+conciseScore+currencyScore+actionabilityScore;
 const grade=score>=90?'A':score>=70?'B':score>=50?'C':score>=30?'D':'F';
 const gaps=[];
 if(!commandSignal)gaps.push('Document verified setup, test and build commands.');
 if(!architectureSignal)gaps.push('Describe the project layout, important modules and data flow.');
 if(!gotchaSignal)gaps.push('Capture non-obvious constraints, pitfalls and failure modes.');
 if(actionabilityScore<9)gaps.push('Turn vague guidance into specific, actionable instructions.');
 if(gitState==='changed_since_head'||stalePaths.length)gaps.push('Recheck changed or missing path references against the current repository before relying on this file.');
 return {score,grade,heuristic:true,criteria:{commands:commandScore,architecture:architectureScore,gotchas:gotchaSignal?15:0,conciseness:conciseScore,currency:currencyScore,actionability:actionabilityScore},signals:{non_empty_lines:nonEmpty.length,actionable_lines:actionable.length,path_references:pathRefs.length,stale_path_references:stalePaths.slice(0,12),git_state:gitState},suggestions:gaps};
}

function conflictKey(line){
 const positive=/^(?:always|must|should|prefer|use|run|keep|ensure)\s+(.+)$/i.exec(line);
 const negative=/^(?:never|must not|should not|do not|don t|avoid)\s+(.+)$/i.exec(line);
 if(positive)return {polarity:'positive',subject:normalize(positive[1])};
 if(negative)return {polarity:'negative',subject:normalize(negative[1])};
 return null;
}

export function inspectInstructionDrift(root){
 const head=gitHead(root),changed=new Set(head?gitChanges(root):[]);
 const discovered=candidates(root),selected=discovered.slice(0,MAX_FILES);
 const files=[];const directives=[];let totalBytes=0;let totalLines=0;let approximateTokens=0;
 for(const rel of selected){
  let full,stat,bytes;
  try{
   full=safeFile(root,rel);
   const read=readSafeBytesFile(full,{maxBytes:MAX_FILE_BYTES});
   if(!read.ok)continue;
   stat=read.stat;bytes=read.bytes;
   if(totalBytes+stat.size>MAX_TOTAL_BYTES)continue;
   if(bytes.includes(0))continue;
   const content=bytes.toString('utf8');
   const lines=content.length?content.split(/\r\n|\n|\r/).length-(/(?:\r\n|\n|\r)$/.test(content)?1:0):0;
   const tier=classifyInstructionTier(content);
   const approxTokens=Math.ceil(bytes.length/4);
   const warnings=[];
   if(lines>INSTRUCTION_WARNING_LINES)warnings.push({code:'over_40_lines',severity:['always_on','task_specific'].includes(tier.tier)?'warning':'info',threshold:INSTRUCTION_WARNING_LINES});
   if(tier.invalid)warnings.push({code:'invalid_tier_declaration',severity:'warning'});
   totalBytes+=bytes.length;totalLines+=lines;approximateTokens+=approxTokens;
   const digest=sha256(bytes);
   const gitState=head?(changed.has(rel)?'changed_since_head':'clean_at_head'):'unknown';
   files.push({path:rel,bytes:bytes.length,lines,approx_tokens:approxTokens,instruction_tier:tier.tier,tier_source:tier.source,warnings,sha256:digest,git_state:gitState,quality:qualityScore(content,gitState,root)});
   if(directives.length<MAX_DIRECTIVES)directives.push(...parseDirectives(content,rel,MAX_DIRECTIVES-directives.length));
  }catch{}
 }
 const duplicateGroups=new Map();
 for(const item of directives){
  if(!duplicateGroups.has(item.key))duplicateGroups.set(item.key,[]);
  duplicateGroups.get(item.key).push(item);
 }
 const duplicates=[...duplicateGroups.values()].filter(group=>group.length>1).slice(0,20)
  .map(group=>({directive:group[0].text,occurrences:group.map(({path,line})=>({path,line}))}));
 const conflictGroups=new Map();
 for(const item of directives){
  if(item.redacted)continue;
  const parsed=conflictKey(item.key);
  if(!parsed||!parsed.subject)continue;
  if(!conflictGroups.has(parsed.subject))conflictGroups.set(parsed.subject,{positive:[],negative:[]});
  conflictGroups.get(parsed.subject)[parsed.polarity].push(item);
 }
 const conflicts=[...conflictGroups.entries()].filter(([,group])=>group.positive.length&&group.negative.length).slice(0,20)
  .map(([subject,group])=>({subject,signals:[
   ...group.positive.slice(0,4).map(({path,line,text})=>({polarity:'positive',path,line,text})),
   ...group.negative.slice(0,4).map(({path,line,text})=>({polarity:'negative',path,line,text}))
  ]}));
 const drift=files.filter(file=>file.git_state==='changed_since_head').map(({path,sha256,bytes})=>({path,sha256,bytes}));
 const revision=sha256(files.map(f=>f.path+':'+f.sha256).sort().join('\n'));
 const qualityScores=files.map(file=>file.quality.score);
 const tierSummary=Object.fromEntries(['always_on','task_specific','reference','unclassified'].map(tier=>{
  const selected=files.filter(file=>file.instruction_tier===tier);
  return [tier,{files:selected.length,lines:selected.reduce((sum,file)=>sum+file.lines,0),bytes:selected.reduce((sum,file)=>sum+file.bytes,0),approx_tokens:selected.reduce((sum,file)=>sum+file.approx_tokens,0),over_40_lines:selected.filter(file=>file.lines>INSTRUCTION_WARNING_LINES).length}];
 }));
 const tierWarnings=files.some(file=>file.warnings.some(warning=>warning.severity==='warning'));
 const qualitySummary={files_scored:qualityScores.length,average_score:qualityScores.length?Math.round(qualityScores.reduce((sum,value)=>sum+value,0)/qualityScores.length):null,grades:Object.fromEntries(['A','B','C','D','F'].map(grade=>[grade,files.filter(file=>file.quality.grade===grade).length])),heuristic:true};
 return {
  action:'instructions',
  status:files.length===0?'not_found':(drift.length||duplicates.length||conflicts.length||tierWarnings||(qualitySummary.average_score!==null&&qualitySummary.average_score<70)?'review_required':'clean'),
  instruction_revision:revision,
  git_head_available:!!head,
  files,
  instruction_tiers:{summary:tierSummary,total_lines:totalLines,total_bytes:totalBytes,approx_tokens:approximateTokens,warning_threshold_lines:INSTRUCTION_WARNING_LINES,over_40_line_policy:'warn_only_no_truncation_or_auto_rewrite'},
  worktree_drift:drift,
  duplicate_directives:duplicates,
  possible_conflicts:conflicts,
  instruction_coverage:{files:files.length,bytes:totalBytes,directives_analyzed:Math.min(directives.length,MAX_DIRECTIVES),candidate_paths_capped:discovered.length>MAX_FILES},
  quality_summary:qualitySummary,
  proposed_updates:files.flatMap(file=>file.quality.suggestions.map(suggestion=>({path:file.path,suggestion,requires_user_approval:true}))).slice(0,24),
  limits:{max_files:MAX_FILES,max_file_bytes:MAX_FILE_BYTES,max_total_bytes:MAX_TOTAL_BYTES,max_directives:MAX_DIRECTIVES},
  read_only:true,
  persisted:false,
  limitations:[
   'Only known instruction-file locations are inspected; unrecognized agent-specific paths may be absent.',
   'Duplicate and conflict findings are deterministic text heuristics, not semantic policy judgments.',
   'Instruction tiers are read only from an explicit pilah_tier frontmatter declaration; filenames do not prove host loading behavior.',
   'Approximate token counts use a bytes/4 heuristic and are not tokenizer measurements.',
   'The 40-line threshold is a warning only; instruction content is never truncated or rewritten.',
   'A clean result means no supported drift/duplicate/conflict signal was found; it does not prove instructions are complete or correct.',
   'No project instructions are rewritten, merged, or persisted.'
  ]
 };
}
export function collectInstructionLearnings(store,workspaceId,revision){
 const row=store.get(
  "SELECT t.id,t.status,t.phase,c.sequence,c.source_revision,c.decisions_json FROM tasks t JOIN task_checkpoints c ON c.task_id=t.id WHERE t.workspace_id=? AND c.sequence=(SELECT MAX(c2.sequence) FROM task_checkpoints c2 WHERE c2.task_id=t.id) ORDER BY t.updated_at DESC LIMIT 1",
  workspaceId
 );
 if(!row)return {status:'none',candidates:[],reason:'No saved task checkpoint exists for this workspace.'};
 if(row.status!=='completed'||row.phase!=='handoff')return {status:'not_ready',candidates:[],reason:'The latest task has not reached a completed handoff.'};
 if(!row.source_revision||row.source_revision!==revision)return {status:'stale',candidates:[],reason:'The saved learning belongs to a different or unpinned source revision.'};
 let decisions=[];
 try{decisions=JSON.parse(row.decisions_json||'[]')}catch{return {status:'invalid',candidates:[],reason:'The saved task decisions could not be parsed.'}}
 const candidates=decisions.filter(value=>typeof value==='string'&&value.length<=240&&/(?:\b(?:always|never|must|should|prefer|avoid|do not|use|keep|ensure)\b|\b(?:jangan|harus|selalu|hindari|gunakan|pastikan)\b)/i.test(value)).slice(0,8);
 return {
  status:candidates.length?'available':'none',
  source_revision:row.source_revision,
  candidates:candidates.map((decision,index)=>({
   index:index+1,
   decision,
   suggested_target:'project-instructions',
   requires_user_approval:true,
   apply_automatically:false
  })),
   reason:candidates.length?'User-saved decisions are candidates for project guidance only.':'No imperative project-rule decisions were saved in the latest completed task.'
  };
 }

function safePatternText(value,max=140){
 if(typeof value!=='string')return '';
 const clean=value.trim().replace(/\s+/g,' ');
 if(!clean||SECRET.test(clean))return '[redacted]';
 return clean.slice(0,max);
}

export function aggregateFailurePatterns(store,workspaceId,{maxReviews=50,maxActivity=200,maxIncidents=50}={}){
 if(!store||!workspaceId)return {status:'none',recurring_patterns:[],coach_proposals:[],scanned:{reviews:0,failed_activity:0,incidents:0},read_only:true};
 const reviews=store.all('SELECT id,verdict,findings_json,created_at FROM task_reviews WHERE workspace_id=? ORDER BY created_at DESC LIMIT ?',workspaceId,maxReviews);
 const failedActivity=store.all("SELECT kind,tool_name,target_hash,error_hash,created_at FROM task_activity WHERE workspace_id=? AND outcome='failed' ORDER BY created_at DESC LIMIT ?",workspaceId,maxActivity);
 const incidents=store.all('SELECT id,title,root_cause,state,created_at FROM incidents WHERE workspace_id=? ORDER BY created_at DESC LIMIT ?',workspaceId,maxIncidents);

 const counts=new Map();
 const bump=(key,entry)=>{
  const existing=counts.get(key);
  if(existing){existing.count+=1;if(entry.latest_at>existing.latest_at)existing.latest_at=entry.latest_at;}
  else counts.set(key,{...entry,count:1});
 };

 for(const r of reviews){
  let findings=[];
  try{findings=JSON.parse(r.findings_json||'[]')}catch{}
  if(!Array.isArray(findings))continue;
  for(const f of findings){
   if(!f||typeof f!=='object')continue;
   const crit=safePatternText(f.criterion_id||'unknown',64);
   const mech=safePatternText(f.failure_mechanism||f.impact||'',100);
   const filePath=safePatternText(f.path||'',120);
   const key=`review:${crit}:${mech||filePath}`;
   bump(key,{
    source:'task_reviews',
    criterion_id:crit,
    path:filePath||null,
    summary:mech||`Repeated review failure on ${crit}`,
    latest_at:r.created_at||''
   });
  }
 }

 for(const a of failedActivity){
  const kind=safePatternText(a.kind||'unknown',32);
  const tool=safePatternText(a.tool_name||'unknown',64);
  const errKey=safePatternText(a.error_hash||a.target_hash||'unknown',24);
  const key=`activity:${kind}:${tool}:${errKey}`;
  bump(key,{
   source:'task_activity',
   kind,
   tool_name:tool,
   summary:`Repeated failed ${kind} via ${tool}`,
   latest_at:a.created_at||''
  });
 }

 for(const inc of incidents){
  const label=safePatternText(inc.root_cause||inc.title||'',120);
  if(!label||label==='[redacted]')continue;
  const key=`incident:${label.toLowerCase()}`;
  bump(key,{
   source:'incidents',
   summary:label,
   latest_at:inc.created_at||''
  });
 }

 const recurring_patterns=[...counts.values()]
  .filter(x=>x.count>=2)
  .sort((a,b)=>b.count-a.count||b.latest_at.localeCompare(a.latest_at))
  .slice(0,8);

 const coach_proposals=recurring_patterns.map((p,index)=>({
  index:index+1,
  source:p.source,
  occurrences:p.count,
  proposal:`Add explicit guardrail in project instructions for recurring pattern (${p.count}x): ${p.summary}`,
  suggested_target:'project-instructions',
  requires_user_approval:true,
  apply_automatically:false
 }));

 return {
  status:recurring_patterns.length?'available':'none',
  recurring_patterns,
  coach_proposals,
  scanned:{reviews:reviews.length,failed_activity:failedActivity.length,incidents:incidents.length},
  read_only:true
 };
}

