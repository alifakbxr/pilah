import {spawnSync} from 'node:child_process';
import {isSafeRelative,shouldIgnore} from './security.mjs';

const MAX_DIFF_BYTES = 512 * 1024;
const MAX_OUTPUT_CHARS = 24000;
const MAX_FILES = 40;
const MAX_HUNKS = 60;
const MAX_CHANGED_LINES = 400;
const SECRET_LINE = /(?:password|passwd|api[ _-]?key|token|cookie|authorization|private[_-]?key|secret)\s*[:=]|\bBearer\s+[A-Za-z0-9._~-]{8,}|\bgh[pousr]_[A-Za-z0-9]{10,}|\bsk-[A-Za-z0-9_-]{12,}|\bAKIA[0-9A-Z]{16}\b|\bnpm_[A-Za-z0-9]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;

function safeText(line) {
  return SECRET_LINE.test(line) ? '[redacted possible secret-bearing diff line]' : line.slice(0, 500);
}

export function parseReviewDiff(diff, {maxOutputChars=MAX_OUTPUT_CHARS}={}) {
  if (typeof diff !== 'string') throw new Error('diff must be a string');
  const files = [];
  let current = null;
  let hunk = null;
  let oldLine = 0;
  let newLine = 0;
  let changedLines = 0;
  let omittedSensitiveFiles = 0;
  let truncated = diff.length > MAX_DIFF_BYTES;

  const finishHunk = () => {
    if (hunk && current) {
      if (current.hunks.length < MAX_HUNKS) current.hunks.push(hunk);
      else truncated = true;
    }
    hunk = null;
  };
  const finishFile = () => {
    finishHunk();
    if (current && current.path) {
      if (!current.allowed) omittedSensitiveFiles++;
      else if (files.length < MAX_FILES) files.push(current);
      else truncated = true;
    }
    current = null;
  };

  for (const line of diff.slice(0, MAX_DIFF_BYTES).split(/\r?\n/)) {
    if (line.startsWith('diff --git ')) {
      finishFile();
      current = {path:null,allowed:false,additions:0,deletions:0,hunks:[]};
      continue;
    }
    if (!current) continue;
    if (line.startsWith('--- a/') && !current.path) {
      const rel = line.slice(6);
      current.path = rel;
      current.allowed = isSafeRelative(rel) && !shouldIgnore(rel);
      continue;
    }
    if (line.startsWith('+++ b/')) {
      const rel = line.slice(6);
      current.path = rel;
      current.allowed = isSafeRelative(rel) && !shouldIgnore(rel);
      continue;
    }
    if (line.startsWith('@@ ')) {
      finishHunk();
      const match = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      if (!match) continue;
      oldLine = Number(match[1]);
      newLine = Number(match[3]);
      hunk = {header:line.slice(0,200),changes:[]};
      continue;
    }
    if (!hunk || !current.allowed) continue;
    if (line.startsWith('+') && !line.startsWith('+++')) {
      current.additions++;
      changedLines++;
      if (hunk.changes.length < 40 && changedLines <= MAX_CHANGED_LINES) {
        hunk.changes.push({kind:'added',line:newLine,text:safeText(line.slice(1))});
      } else truncated = true;
      newLine++;
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      current.deletions++;
      changedLines++;
      if (hunk.changes.length < 40 && changedLines <= MAX_CHANGED_LINES) {
        hunk.changes.push({kind:'removed',line:oldLine,text:safeText(line.slice(1))});
      } else truncated = true;
      oldLine++;
    } else if (line.startsWith(' ')) {
      oldLine++;
      newLine++;
    }
  }
  finishFile();

  const selected = [];
  let remaining = maxOutputChars;
  for (const file of files) {
    if (selected.length >= MAX_FILES || remaining < 200) { truncated = true; break; }
    const compactHunks = [];
    for (const item of file.hunks) {
      const changes = item.changes.slice(0,20);
      const cost = JSON.stringify(changes).length + 100;
      if (cost > remaining) { truncated = true; break; }
      compactHunks.push({...item,changes});
      remaining -= cost;
    }
    selected.push({path:file.path,additions:file.additions,deletions:file.deletions,hunks:compactHunks});
  }
  return {
    status:files.length?'available':'no_changes',
    files:selected,
    changed_files:selected.map(file=>file.path),
    summary:{files:selected.length,additions:selected.reduce((sum,file)=>sum+file.additions,0),deletions:selected.reduce((sum,file)=>sum+file.deletions,0),changed_lines:changedLines},
    omitted_sensitive_files:omittedSensitiveFiles,
    truncated,
    source:'git_diff_head',
    evidence_scope:'read_only_diff_context_not_a_review_verdict',
    limitations:[
      'Only tracked changes represented by git diff HEAD are included; untracked files are not reviewed.',
      'Diff lines that resemble secrets are redacted; redaction may omit useful context.',
      'A diff summary is not proof of correctness, and pre-existing defects are outside this change scope.',
      'The output is bounded; omitted lines and files require native inspection.'
    ]
  };
}

export function collectReviewDiff(root, {exec=spawnSync}={}) {
  const result = exec('git',['-c','core.fsmonitor=false','--no-pager','diff','--no-ext-diff','--unified=3','HEAD','--'],{
    cwd:root,encoding:'utf8',timeout:5000,windowsHide:true,maxBuffer:MAX_DIFF_BYTES
  });
  if (!result || result.error || result.status !== 0 || typeof result.stdout !== 'string') {
    return {status:'unavailable',changed_files:[],files:[],summary:{files:0,additions:0,deletions:0,changed_lines:0},reason:'Git diff is unavailable for this workspace.'};
  }
  return parseReviewDiff(result.stdout);
}
