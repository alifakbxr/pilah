import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {inspectInstructionDrift,collectInstructionLearnings} from '../src/instruction-drift.mjs';

function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-instruction-drift-'));
 const write=(rel,text)=>{
  const full=path.join(root,rel);
  fs.mkdirSync(path.dirname(full),{recursive:true});
  fs.writeFileSync(full,text);
 };
 return {root,write,close:()=>fs.rmSync(root,{recursive:true,force:true})};
}

test('instruction audit reports exact duplicates and narrow polarity conflicts without rewriting files',()=>{
 const f=fixture();
 try{
  f.write('AGENTS.md','# Project rules\nAlways use pnpm for project commands.\nAlways keep secrets out of source files.\n');
  f.write('.github/copilot-instructions.md','Always use pnpm for project commands.\nPrefer small, reviewed changes.\n');
  f.write('src/AGENTS.md','Do not use pnpm for project commands.\nAlways use api_key=private-value for local tests.\nDo not use api_key=private-value for local tests.\n');
  const before=fs.readFileSync(path.join(f.root,'AGENTS.md'),'utf8');
  const report=inspectInstructionDrift(f.root);
  assert.equal(report.action,'instructions');
  assert.equal(report.status,'review_required');
  assert.ok(report.files.some(x=>x.path==='AGENTS.md'));
  assert.ok(report.duplicate_directives.some(x=>x.occurrences.length===2));
  assert.ok(report.possible_conflicts.some(x=>x.subject==='use pnpm for project commands'));
  const secret=report.files.find(x=>x.path==='src/AGENTS.md');
  assert.ok(secret);
  assert.equal(report.persisted,false);
  assert.equal(fs.readFileSync(path.join(f.root,'AGENTS.md'),'utf8'),before);
  assert.ok(report.possible_conflicts.flatMap(x=>x.signals).every(x=>!x.text.includes('private-value')));
  assert.equal(JSON.stringify(report).includes('private-value'),false);
 }finally{f.close()}
});

test('instruction revision changes when an instruction file changes and clean worktree state stays explicit',()=>{
 const f=fixture();
 try{
  f.write('CLAUDE.md','Prefer small focused changes and preserve project conventions.\n');
  const first=inspectInstructionDrift(f.root);
  f.write('CLAUDE.md','Prefer small focused changes and preserve project conventions.\nAlways run the existing tests before handoff.\n');
  const second=inspectInstructionDrift(f.root);
  assert.notEqual(first.instruction_revision,second.instruction_revision);
  assert.equal(second.git_head_available,false);
  assert.equal(second.files[0].git_state,'unknown');
  assert.equal(second.worktree_drift.length,0);
 }finally{f.close()}
});

test('instruction audit scores quality and proposes changes without modifying files',()=>{
 const f=fixture();
 try{
  f.write('AGENTS.md','# Rules\nPrefer clear code.\nAlways inspect src/missing-module.mjs before editing.\n');
  const before=fs.readFileSync(path.join(f.root,'AGENTS.md'),'utf8');
  const report=inspectInstructionDrift(f.root);
  const file=report.files.find(x=>x.path==='AGENTS.md');
  assert.ok(file.quality);
  assert.ok(file.quality.score>=0&&file.quality.score<=100);
  assert.equal(file.quality.heuristic,true);
  assert.ok(file.quality.signals.stale_path_references.includes('src/missing-module.mjs'));
  assert.ok(report.quality_summary.files_scored>=1);
  assert.ok(report.proposed_updates.some(x=>x.path==='AGENTS.md'));
  assert.ok(report.proposed_updates.every(x=>x.requires_user_approval===true));
  assert.equal(fs.readFileSync(path.join(f.root,'AGENTS.md'),'utf8'),before);
 }finally{f.close()}
});

test('instruction audit surfaces only completed, revision-matched task decisions as approval-gated learning candidates',()=>{
 const row={id:'task-123456789012',status:'completed',phase:'handoff',sequence:3,source_revision:'rev-current',decisions_json:JSON.stringify(['Always add a regression test for tenant access.','Use the existing service layer for payment changes.','The investigation took two hours.'])};
 const store={get:()=>row};
 const result=collectInstructionLearnings(store,'workspace-1','rev-current');
 assert.equal(result.status,'available');
 assert.equal(result.candidates.length,2);
 assert.ok(result.candidates.every(x=>x.requires_user_approval===true&&x.apply_automatically===false));
 assert.equal(collectInstructionLearnings(store,'workspace-1','rev-old').status,'stale');
 assert.equal(collectInstructionLearnings({get:()=>null},'workspace-1','rev-current').status,'none');
 assert.equal(collectInstructionLearnings({get:()=>({...row,status:'in_progress'})},'workspace-1','rev-current').status,'not_ready');
});

test('instruction audit skips oversized, binary and symlinked instruction files',()=>{
 const f=fixture();
 try{
  f.write('AGENTS.md','A valid project instruction file with enough text to be included.\n');
  f.write('large/AGENTS.md','x'.repeat(70*1024));
  f.write('outside.md','private');
  fs.mkdirSync(path.join(f.root,'linked'));
  fs.symlinkSync(path.join(f.root,'outside.md'),path.join(f.root,'linked','AGENTS.md'));
  const report=inspectInstructionDrift(f.root);
  assert.deepEqual(report.files.map(x=>x.path),['AGENTS.md']);
  assert.ok(report.limits.max_file_bytes===64*1024);
 }finally{f.close()}
});
