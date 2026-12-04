import fs from 'node:fs';
import path from 'node:path';
import {safeFile,sha256,shouldIgnore} from './security.mjs';
import {gitChanges,gitHead} from './scanner.mjs';

const MAX_FILES=32;
const MAX_FILE_BYTES=64*1024;
const MAX_TOTAL_BYTES=512*1024;
const MAX_DIRECTIVES=400;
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
 const files=[];const directives=[];let totalBytes=0;
 for(const rel of selected){
  let full,stat;
  try{
   full=safeFile(root,rel);stat=fs.lstatSync(full);
   if(!stat.isFile()||stat.isSymbolicLink()||stat.size>MAX_FILE_BYTES||totalBytes+stat.size>MAX_TOTAL_BYTES)continue;
   const bytes=fs.readFileSync(full);
   if(bytes.includes(0))continue;
   const content=bytes.toString('utf8');
   totalBytes+=bytes.length;
   const digest=sha256(bytes);
   files.push({path:rel,bytes:bytes.length,sha256:digest,git_state:head?(changed.has(rel)?'changed_since_head':'clean_at_head'):'unknown'});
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
 return {
  action:'instructions',
  status:files.length===0?'not_found':(drift.length||duplicates.length||conflicts.length?'review_required':'clean'),
  instruction_revision:revision,
  git_head_available:!!head,
  files,
  worktree_drift:drift,
  duplicate_directives:duplicates,
  possible_conflicts:conflicts,
  instruction_coverage:{files:files.length,bytes:totalBytes,directives_analyzed:Math.min(directives.length,MAX_DIRECTIVES),candidate_paths_capped:discovered.length>MAX_FILES},
  limits:{max_files:MAX_FILES,max_file_bytes:MAX_FILE_BYTES,max_total_bytes:MAX_TOTAL_BYTES,max_directives:MAX_DIRECTIVES},
  read_only:true,
  persisted:false,
  limitations:[
   'Only known instruction-file locations are inspected; unrecognized agent-specific paths may be absent.',
   'Duplicate and conflict findings are deterministic text heuristics, not semantic policy judgments.',
   'A clean result means no supported drift/duplicate/conflict signal was found; it does not prove instructions are complete or correct.',
   'No project instructions are rewritten, merged, or persisted.'
  ]
 };
}
