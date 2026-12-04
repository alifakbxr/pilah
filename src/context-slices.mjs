import fs from 'node:fs';
import {safeFile,shouldIgnore} from './security.mjs';

const MAX_SLICE_LINES=80;
const MAX_TOTAL_LINES=200;
const MAX_FILE_BYTES=256*1024;
const MAX_OUTPUT_CHARS=16000;
const SECRET_LINE=/(?:password|passwd|api[ _-]?key|token|cookie|authorization|private[_-]?key|secret)\\s*[:=]|\\bBearer\\s+[A-Za-z0-9._~-]{8,}|\\bgh[pousr]_[A-Za-z0-9]{10,}|\\bsk-[A-Za-z0-9_-]{12,}|\\bAKIA[0-9A-Z]{16}\\b|\\bnpm_[A-Za-z0-9]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;

function redact(line){return SECRET_LINE.test(line)?'[redacted possible secret-bearing line]':line.slice(0,500)}

export function readContextSlices(root,queries,{compact=false}={}){
 if(!Array.isArray(queries)||queries.length<1||queries.length>(compact?4:6)||queries.some(x=>typeof x!=='string'||x.length>160))throw new Error('queries must contain 1 to 6 bounded path:start-end ranges');
 const maxLines=compact?40:MAX_SLICE_LINES;
 const totalLimit=compact?100:MAX_TOTAL_LINES;
 const slices=[];
 let totalLines=0,totalChars=0;
 for(const query of queries){
  const match=query.match(/^(.+):(\\d+)-(\\d+)$/);
  if(!match)throw new Error('Each slice query must use relative/path.ext:start-end format');
  const rel=match[1].replaceAll('\\\\','/');
  const start=Number(match[2]),requestedEnd=Number(match[3]);
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(requestedEnd)||start<1||requestedEnd<start||requestedEnd-start+1>maxLines)throw new Error('Slice line ranges must be positive, ordered and within the per-slice limit');
  if(totalLines+requestedEnd-start+1>totalLimit)throw new Error('Aggregate slice line limit exceeded');
  if(shouldIgnore(rel))throw new Error('Sensitive or ignored paths cannot be sliced');
  const file=safeFile(root,rel);
  const stat=fs.statSync(file);
  if(!stat.isFile())throw new Error('Slice target must be a regular file');
  if(stat.size>MAX_FILE_BYTES)throw new Error('Slice target exceeds the bounded file size');
  const buffer=fs.readFileSync(file);
  if(buffer.includes(0))throw new Error('Binary files cannot be sliced');
  const lines=buffer.toString('utf8').split(/\\r?\\n/);
  const end=Math.min(requestedEnd,lines.length);
  const selected=lines.slice(start-1,end).map((line,index)=>({line:start+index,text:redact(line)}));
  const content=selected.map(x=>String(x.line).padStart(5,' ')+'  '+x.text).join('\\n');
  const size=content.length;
  if(totalChars+size>MAX_OUTPUT_CHARS)throw new Error('Aggregate slice output exceeds the bounded character budget');
  totalChars+=size;
  totalLines+=selected.length;
  slices.push({path:rel,requested:{start_line:start,end_line:requestedEnd},actual:{start_line:start,end_line:end},line_count:selected.length,truncated:end<requestedEnd,content});
 }
 return {
  action:'slices',
  status:'available',
  slices,
  budget:{max_lines:totalLimit,returned_lines:totalLines,max_output_chars:MAX_OUTPUT_CHARS,returned_chars:totalChars},
  read_only:true,
  limitations:[
   'Slices are direct file excerpts, not semantic proof of caller/callee behavior.',
   'Secret-like lines are redacted heuristically; inspect sensitive files only through approved native workflows.',
   'Files outside the workspace, ignored paths, symlinks, binary files and oversized files are not returned.'
  ]
 };
}
