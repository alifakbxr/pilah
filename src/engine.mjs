import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {Store,uniqueId} from './storage.mjs';
import {requireAuthorizedWorkspace,sha256,cleanError,safeFile,getCompactMode,getHomeDir,isSamePath,isSameOrDescendantPath,readSafeJsonFile} from './security.mjs';
import {discover,createGraph,extractFileGraphDelta,isAliasConfigPath,isManifestPath,snapshotOf,gitHead,discoverTestCommands} from './scanner.mjs';
import {contextQuery,batchContextQuery,analyzeImpact,shortGraphSummary,validateChangedPaths} from './graph.mjs';
import {planVerification,assessVerification,listEvidence,freshness,verifyHandoff} from './verification.mjs';
import {estimateTokens,getSessionTokenUsage,analyzeWorkspaceTokens,skeletonizeCode} from './tokens.mjs';
import {scanConversationHistory,attachReportSize} from './conversations.mjs';
import {evaluateSemanticClaims} from './semantic-evidence.mjs';
import {assessBrowserEvidence,assessVisualQaReport} from './browser-evidence.mjs';

import {assessRelease} from '../scripts/evaluate-acceptance.mjs';

import {adviseOrchestration} from './orchestration-advisor.mjs';
import {saveRecoveryCheckpoint,recoveryStatus} from './model-recovery.mjs';
import {startTask,checkpointTask,getTask,linkTaskAgent} from './task-continuity.mjs';
import {auditTaskReview,validateTaskPlanScope,detectToolCallLoop} from './task-audit.mjs';
import {captureTaskContext,restoreTaskContext} from './task-context.mjs';
import {selectAdaptiveStrategy} from './adaptive-strategy.mjs';
import {assessTaskIntegrity} from './integrity-verifier.mjs';
import {analyzeTaskActivity} from './task-activity.mjs';
import {inspectInstructionDrift,collectInstructionLearnings,aggregateFailurePatterns} from './instruction-drift.mjs';
import {planContext} from './context-planner.mjs';
import {planTaskWorkflow} from './task-workflow.mjs';
import {collectReviewDiff} from './review-context.mjs';
import {readContextSlices} from './context-slices.mjs';
import {deduplicateContextFragments} from './context-compressor.mjs';
import {buildCompactContinuityPackage,verifyPostCompactState} from './compact-continuity.mjs';
import {assembleContext} from './context-assembly.mjs';
import {ExtensionHost} from './extension-host.mjs';
import {proposeRiskTests} from './risk-guidance.mjs';
import {classifyNativeToolFailure} from './native-tool-recovery.mjs';
import {recordRcaIncident,addRcaHypothesis,assessRcaHypothesis,listRcaIncidents,listRcaHypotheses,deleteRcaIncident} from './rca.mjs';

function buildReviewPacket(store,s,changed=[],compact=false){
  validateChangedPaths(changed);
  const diff=collectReviewDiff(s.root);
  const reviewPaths=changed.length?changed:diff.changed_files||[];
  const impact=analyzeImpact(store,s.wsId,s.root,{changed:reviewPaths});
  const instructionAudit=inspectInstructionDrift(s.root);
  const riskTests=proposeRiskTests({paths:reviewPaths,compact});
  return {
    revision:s.revision,
    operation:'review',
    status:diff.status==='available'?'context_ready':diff.status,
    verdict:'not_assessed',
    changed_files:reviewPaths,
    diff,
    impact:{
      risk:impact.risk,
      signals:impact.signals,
      affected:impact.affected.slice(0,12).map(({kind,path,label,basis})=>({kind,path,label,basis})),
      related_tests:impact.related_tests.slice(0,12),
      coverage:impact.coverage,
      uncertainty:impact.uncertainty
    },
    instruction_review:{
      status:instructionAudit.status,
      quality_summary:instructionAudit.quality_summary,
      possible_conflicts:instructionAudit.possible_conflicts,
      proposed_updates:instructionAudit.proposed_updates.slice(0,12),
      heuristic:true
    },
    risk_test_suggestions:riskTests,
    review_checklist:[
      'Inspect each changed line for behavior, error handling and unintended side effects.',
      'Check authorization, tenant boundaries, secrets and data invariants where applicable.',
      'Compare changed code with the current project instructions and nearby working patterns.',
      'Trace important callers and consumers; treat static graph relations as candidates.',
      'Confirm regression tests cover both success and negative paths.',
      'Report only actionable findings with a changed location, failure mechanism and supporting evidence.'
    ],
    execution:{read_only:true,read_only_git_diff:true,project_commands_executed:false,files_modified:false,automatic_workers_launched:false},
    limitations:[
      'This is a review context packet, not an automated correctness verdict or a model-generated finding list.',
      'Tracked git diff only; untracked files are not included unless explicitly inspected by the host.',
      'Static impact, instruction quality and risk test suggestions remain heuristic.',
      'No confidence score is assigned without a concrete, independently checked finding.'
    ]
  };
}

export class Engine {
  constructor({store,extensionHost=null}={}) {this.store=store||new Store();this.owned=!store;this.extensions=extensionHost||new ExtensionHost();this._impactCache=new Map();this._impactCacheStats={hits:0,misses:0};}
  getImpactCacheStats(){return {...this._impactCacheStats,size:this._impactCache.size};}
  close(){if(this.owned)this.store.close()}
  sync(workspace,{verifyIntegrity=false}={}){
    const scanStarted=performance.now();
    const root=requireAuthorizedWorkspace(workspace),wsId=this.store.register(root);
    const cachedFiles=new Map(this.store.all('SELECT path,content_sha AS hash,language,bytes,mtime_ms,ctime_ms FROM files WHERE workspace_id=?',wsId).map(r=>[r.path,r]));
    const index=discover(root,{cachedFiles:verifyIntegrity?null:cachedFiles}), git=gitHead(root);
    const snapshot=sha256((git||'no-git')+'|'+snapshotOf(index));
    const current=this.store.latest(wsId);
    const workspaceState=this.store.get('SELECT indexed_revision_id FROM workspaces WHERE id=?',wsId);
    const cacheMatchesIndex=cachedFiles.size===index.files.length&&index.files.every(file=>{
      const cached=cachedFiles.get(file.path);
      return cached&&cached.hash===file.hash&&cached.bytes===file.bytes;
    });
    const rebuildIndex=!current||current.snapshot_sha!==snapshot||
      workspaceState?.indexed_revision_id!==current.id||!cacheMatchesIndex;
    let revision, incrementalRebuild=false, parsedFiles=0;
    if(rebuildIndex){
      const sameFileSet=Boolean(current&&workspaceState?.indexed_revision_id===current.id&&cachedFiles.size===index.files.length&&index.files.every(f=>cachedFiles.has(f.path)));
      const changedFiles=sameFileSet?index.files.filter(f=>{const c=cachedFiles.get(f.path);return !c||c.hash!==f.hash||c.bytes!==f.bytes;}):[];
      const canPatch=this.store.persistIndex===Store.prototype.persistIndex&&sameFileSet&&changedFiles.length>0&&changedFiles.length<=Math.max(25,Math.floor(index.files.length*0.25))&&changedFiles.every(f=>!isAliasConfigPath(f.path)&&!isManifestPath(f.path));
      if(canPatch){
        const changedPaths=changedFiles.map(f=>f.path);
        for(const f of changedFiles){
          if(f.text===null){try{f.text=fs.readFileSync(safeFile(root,f.path),'utf8')}catch{f.text=''}}
        }
        // Load tiny local alias configs (tsconfig/jsconfig/composer) if present and not yet read.
        for(const f of index.files){
          if(f.text===null&&isAliasConfigPath(f.path)){try{f.text=fs.readFileSync(safeFile(root,f.path),'utf8')}catch{f.text=''}}
        }
        const delta=extractFileGraphDelta(index,changedPaths);
        revision=this.store.persistIncrementalSnapshot(wsId,snapshot,git,{os:os.platform(),arch:os.arch(),node:process.versions.node},
          changedFiles.map(({text,...rest})=>rest),changedPaths,delta.nodes,delta.edges);
        incrementalRebuild=true;
        parsedFiles=changedFiles.length;
      }else{
        for(const f of index.files){
          if(f.text===null){
            try{f.text=fs.readFileSync(safeFile(root,f.path),'utf8')}catch{f.text=''}
          }
        }
        const graph=createGraph(index);
        revision=this.store.persistSnapshot(wsId,snapshot,git,{os:os.platform(),arch:os.arch(),node:process.versions.node},
          index.files.map(({text,...rest})=>rest),graph.nodes,graph.edges);
        parsedFiles=index.files.length;
      }
    }else{
      revision=current.id;
      // A content-identical edit updates ctime but not the source revision.
      // Refresh only changed metadata; do not rebuild the graph or write
      // unchanged cache rows on normal warm MCP calls.
      const changedMetadata=index.files.filter(f=>{
        const old=cachedFiles.get(f.path);
        return old&&f.hash===old.hash&&(old.ctime_ms!==f.ctime_ms||old.mtime_ms!==f.mtime_ms);
      });
      if(changedMetadata.length){
        this.store.transaction(()=>{
          const refresh=this.store.db.prepare(
            'UPDATE files SET mtime_ms=?,ctime_ms=? WHERE workspace_id=? AND path=? AND content_sha=?'
          );
          for(const f of changedMetadata)refresh.run(f.mtime_ms??null,f.ctime_ms??null,wsId,f.path,f.hash);
        });
      }
    }
    const result={root,wsId,revision,index,git,snapshot,skipped:index.skipped,scan_stats:{...index.scan_stats,incremental_rebuild:incrementalRebuild,parsed_files:parsedFiles,sync_duration_ms:Math.round((performance.now()-scanStarted)*100)/100},source_integrity_complete:index.integrityComplete!==false};
    if(this.extensions&&this.extensions.list().length>0){
      result.extension_advisories=this.extensions.runIntegrityAnalyzers({workspace_id:wsId,revision,file_count:index.files.length,incremental_rebuild:incrementalRebuild});
    }
    return result;
  }
  resolveMeta(workspace){
    const root=requireAuthorizedWorkspace(workspace),wsId=this.store.register(root);
    const current=this.store.latest(wsId);
    if(!current) return this.sync(workspace);
    return {root,wsId,revision:current.id,git:current.git_head};
  }
  context({workspace,action='inspect',query='',queries=[],limit=12,budget_tokens=2500,history_scope='current',history_limit=10,file=null,files=[],task={},path:targetPath=null}={}){
    const compact=getCompactMode();
    if(action==='query'&&query.length>160)throw new Error('query must be at most 160 characters');
    if(action==='orchestration'){requireAuthorizedWorkspace(workspace);return adviseOrchestration(task)}
    if(action==='compact_continuity'){
      const s=this.sync(workspace,{verifyIntegrity:false});
      const pkg=buildCompactContinuityPackage(this.store,s.wsId,{maxTokens:budget_tokens||1200,activeFiles:files});
      const post_compact_verification=verifyPostCompactState(pkg,s.root);
      return {workspace_id:s.wsId,read_only:true,...pkg,post_compact_verification};
    }
    if(action==='slices'){
      const s=this.sync(workspace,{verifyIntegrity:true});
      const sliced=readContextSlices(s.root,queries,{compact});
      if(Array.isArray(sliced.slices)&&sliced.slices.length>1){
        const dedup=deduplicateContextFragments(
          sliced.slices.map(x=>({id:x.path,range:`${x.actual.start_line}-${x.actual.end_line}`,content:x.content}))
        );
        if(dedup.deduplicated_count>0){
          sliced.slices=sliced.slices.map((x,idx)=>({...x,content:dedup.fragments[idx].content,deduplicated:dedup.fragments[idx].deduplicated}));
          sliced.deduplication={deduplicated_count:dedup.deduplicated_count,saved_pct:dedup.saved_pct};
        }
      }
      return {workspace_id:s.wsId,revision:s.revision,read_only:true,...sliced};
    }
    if(action==='assemble'){
      return assembleContext(this,{workspace,task:typeof task?.summary==='string'?task.summary:query,changed:files,query,budgetTokens:budget_tokens});
    }
    if(action==='plan'){
      const s=this.sync(workspace,{verifyIntegrity:true});
      const planned=planContext(this.store,s.wsId,{task:query,seedFiles:files,budgetTokens:budget_tokens,compact});
      const workflow=planTaskWorkflow({task:query,scope_known:files.length>0});
      const adaptive_strategy=selectAdaptiveStrategy({
        task:query,
        repoFiles:s.index?.files?.length||0,
        affectedFiles:planned.selected_files?.length||files.length,
        complexity:workflow.complexity,
        risk:workflow.risk,
        scopeKnown:files.length>0
      });
      return {workspace_id:s.wsId,revision:s.revision,git_head:s.git,read_only:true,...planned,workflow,adaptive_strategy};
    }
    if(action==='tokens'&&history_scope==='all'){
      // This must be an explicit tokens action. Do not walk private transcripts
      // as a side effect of ordinary inspect/impact calls.
      requireAuthorizedWorkspace(workspace);
      const output=scanConversationHistory({
        dataDirPath:this.store.base,
        limit:Math.min(10,history_limit||10),
      });
      attachReportSize(output,{format:'json'});
      return {action:'tokens',history:output,note:'Historical token counters are not equivalent to provider-reported usage.'};
    }
    if(action==='skeleton'){
      // The preview must be labeled with the revision of the bytes actually read.
      const s=this.sync(workspace,{verifyIntegrity:true});
      const singleTarget=file||targetPath;
      const targets=[...(typeof singleTarget==='string'&&singleTarget.trim()?[singleTarget.trim()]:[]),...(Array.isArray(files)?files:[])].filter(Boolean);
      const uniqueTargets=[...new Set(targets)].slice(0,20);
      if(!uniqueTargets.length) throw new Error('Provide file or files for action="skeleton"');
      let totalRaw=0, totalSkel=0;
      const outputCharBudget=compact?4800:32000;
      const perFileCharBudget=compact?1600:6000;
      let remainingOutputChars=outputCharBudget;
      let omittedFiles=0;
      const items=[];
      for(const [index,rel] of uniqueTargets.entries()){
        if(compact&&index>=6){
          omittedFiles++;
          items.push({file:rel,skipped:true,reason:'compact_file_budget'});
          continue;
        }
        const full=safeFile(s.root,rel);
        const stat=fs.statSync(full);
        if(stat.size>160*1024 || remainingOutputChars<100){
          omittedFiles++;
          items.push({file:rel,skipped:true,reason:stat.size>160*1024?'source_too_large':'response_budget_exhausted'});
          continue;
        }
        const raw=fs.readFileSync(full,'utf8');
        const wholeSkeleton=skeletonizeCode(raw,path.extname(rel));
        const cap=Math.min(perFileCharBudget,remainingOutputChars);
        const skeleton=wholeSkeleton.length>cap?wholeSkeleton.slice(0,cap):wholeSkeleton;
        const truncated=skeleton.length<wholeSkeleton.length;
        remainingOutputChars-=skeleton.length;
        const rawTokens=estimateTokens(raw);
        const skelTokens=estimateTokens(skeleton);
        totalRaw+=rawTokens;totalSkel+=skelTokens;
        items.push({
          file:rel,
          ...(compact?{}:{estimated_source_tokens:rawTokens,estimated_preview_tokens:skelTokens}),
          skeleton,
          truncated,
          ...(truncated?{warning:'Preview truncated. Do not infer complete code behavior from this excerpt.'}:{}),
        });
      }
      const payload={
        workspace_id:s.wsId,
        revision:s.revision,
        action:'skeleton',
        files:items,
        summary:{
          estimated_source_tokens:totalRaw,
          estimated_preview_tokens:totalSkel,
          estimated_preview_only:true,
          preview_char_budget:outputCharBudget,
          omitted_files:omittedFiles,
          truncated_files:items.filter(x=>x.truncated).length,
          note:compact?'Payload estimates only; no billed savings proven.':'These are relative payload-size estimates; no model usage or net savings were measured.',
        },
        ...(compact?{compact:true}:{}),
      };
      this.store.recordTelemetry(s.wsId,{toolName:'pilah_context',action:'skeleton',rawScopeTokens:totalRaw,responseTokens:estimateTokens(JSON.stringify(payload)),scanStats:s.scan_stats});
      return payload;
    }

    const s=this.sync(workspace,{verifyIntegrity:action==='freshness'||action==='query'||action==='batch_query'||action==='instructions'||action==='inspect'});
    const base={
      workspace_id:s.wsId,
      revision:s.revision,
      git_head:s.git,
      coverage:{
        ...shortGraphSummary(this.store,s.wsId),
        skipped_files:s.skipped.length,
        incomplete:s.skipped.length>0,
        source_integrity_complete:s.source_integrity_complete,
      },
      read_only:true,
    };

    if(action==='batch_query'){
      const qRes=batchContextQuery(this.store,s.wsId,{queries,limit,compact,root:s.root});
      const payload={...base,...qRes,...(compact?{compact:true}:{})};
      const fileBytes=new Map(s.index.files.map(f=>[f.path,f.bytes]));
      const matchedFiles=new Set(qRes.nodes.map(n=>n.file).filter(Boolean));
      let rawBytes=0;
      for(const fp of matchedFiles)rawBytes+=fileBytes.get(fp)||0;
      this.store.recordTelemetry(s.wsId,{toolName:'pilah_context',action:'batch_query',rawScopeTokens:estimateTokens(rawBytes),responseTokens:estimateTokens(JSON.stringify(payload)),scanStats:s.scan_stats});
      return payload;
    }

    if(action==='query'){
      const qRes=contextQuery(this.store,s.wsId,{query,limit,root:s.root});
      if(compact){
        // Keep full uncertainty statements: compact output cannot change
        // the meaning of coverage/safety limits.
        const originalEdges=qRes.relations.length;
        if(originalEdges>12){
          qRes.relations=qRes.relations.slice(0,12);
          qRes.relations_truncated=true;
          qRes.relations_before_compaction=originalEdges;
        }
      }
      const payload={...base,...qRes,...(compact?{compact:true}:{})};
      const fileBytes=new Map(s.index.files.map(f=>[f.path,f.bytes]));
      const matchedFiles=new Set(qRes.nodes.map(n=>n.file).filter(Boolean));
      let rawBytes=0;
      for(const fp of matchedFiles) rawBytes+=fileBytes.get(fp)||0;
      this.store.recordTelemetry(s.wsId,{toolName:'pilah_context',action:'query',rawScopeTokens:estimateTokens(rawBytes),responseTokens:estimateTokens(JSON.stringify(payload)),scanStats:s.scan_stats});
      return payload;
    }
    if(action==='instructions'){
      const report=inspectInstructionDrift(s.root);
      const learnings=collectInstructionLearnings(this.store,s.wsId,s.revision);
      const failurePatterns=aggregateFailurePatterns(this.store,s.wsId);
      return {...base,...report,learning_candidates:learnings,failure_patterns:failurePatterns,...(compact?{compact:true}:{})};
    }
    if(action==='freshness'){
      return {...base,evidence:freshness(this.store,s.wsId,s.root,s.revision),...(compact?{compact:true}:{})};
    }

    if(action==='inspect'){
      const cmdInfo=discoverTestCommands(s.index,s.root);
      return {
        ...base,
        index_scan_stats:s.scan_stats,
        ecosystems:cmdInfo.suggestions.map(x=>x.ecosystem),
        test_candidates:cmdInfo.testFiles.slice(0,25),
        limitations:compact?['Static heuristic analysis']:['Language analysis is heuristic and static; relationships may be incomplete.'],
        ...(compact?{compact:true}:{}),
      };
    }
    if(action==='tokens'){
      // Explicit-only telemetry: do not spend computation or context space on every inspect.
      const telemetrySummary=this.store.getTelemetrySummary(s.wsId);
      const wsTokens=analyzeWorkspaceTokens(s.index,[],telemetrySummary);
      base.coverage.estimated_workspace_source_tokens=wsTokens.total_estimated_tokens;
      base.coverage.source_token_estimate_only=true;
      const trimmedWsTokens=compact?{...wsTokens,top_consumers:wsTokens.top_consumers.slice(0,5)}:wsTokens;
      // Current conversation is selected from PILAH SessionStart hook when
      // present. This still works for conversations created before installing PILAH.
      const latest=scanConversationHistory({
        dataDirPath:this.store.base,limit:1,onlyLatest:true
      });
      attachReportSize(latest,{format:'json'});
      // The workspace index cannot measure Gemini usage; never auto-read private
      // Antigravity transcripts or report fabricated percentages.
      return {
        ...base,
        workspace_tokens:trimmedWsTokens,
        conversation_history:latest,
        session_usage:{
          status:'not_available',
          source:null,
          usage:null,
          reason:'No provider-reported Antigravity CLI usage supplied. Use pilah tokens --usage-file <official agy JSON output>.',
        },
        ...(compact?{compact:true}:{}),
      };
    }
    throw new Error('Unknown context action');
  }
  impact({workspace,changed=[],depth=3,summary=false,cursor}={}){
    validateChangedPaths(changed);
    // One opaque continuation token rather than three extra MCP parameters.
    // It pins source revision and query scope; no paths or code are embedded.
    const parsed=cursor===undefined?null:typeof cursor==='string'
      ? /^([at]):([a-f0-9]{32,64}):([a-f0-9]{8}):([0-9]{1,3})$/.exec(cursor)
      : null;
    if(cursor!==undefined&&!parsed)throw new Error('Invalid impact cursor');
    const pageOffset=parsed?Number(parsed[4]):0;
    const pageSize=parsed?.[1]==='a'?25:10;
    if(parsed&&(pageOffset<pageSize||pageOffset>350||pageOffset%pageSize!==0))
      throw new Error('Invalid impact cursor');
    if(summary&&parsed)throw new Error('Impact summary cannot use cursor');
    const compact=getCompactMode();
    const s=this.sync(workspace,{verifyIntegrity:true});
    if(parsed&&parsed[2]!==s.revision)throw new Error('Impact page source revision mismatch');
    const affectedOffset=parsed?.[1]==='a'?pageOffset:0;
    const relatedTestsOffset=parsed?.[1]==='t'?pageOffset:0;
    const cappedDepth=Math.min(6,Math.max(1,Number(depth)||3));
    const preScope=changed.length?sha256(JSON.stringify({changed,depth:cappedDepth})).slice(0,8):null;
    const cacheKey=preScope?`${s.wsId}:${s.revision}:${preScope}:${affectedOffset}:${relatedTestsOffset}:${summary}:${compact}`:null;
    if(cacheKey&&!parsed&&this._impactCache.has(cacheKey)){
      this._impactCacheStats.hits++;
      return structuredClone(this._impactCache.get(cacheKey));
    }
    this._impactCacheStats.misses++;
    const res=analyzeImpact(this.store,s.wsId,s.root,{
      changed,depth,
      affected_offset:affectedOffset,
      related_tests_offset:relatedTestsOffset,
    });
    const scope=sha256(JSON.stringify({
      changed:res.changed,depth:cappedDepth
    })).slice(0,8);
    if(parsed&&parsed[3]!==scope)throw new Error('Impact page scope mismatch');
    const finalCacheKey=`${s.wsId}:${s.revision}:${scope}:${affectedOffset}:${relatedTestsOffset}:${summary}:${compact}`;
    const cachePut=(val)=>{
      if(this._impactCache.size>=32){const firstKey=this._impactCache.keys().next().value;this._impactCache.delete(firstKey);}
      this._impactCache.set(finalCacheKey,structuredClone(val));
      if(cacheKey&&cacheKey!==finalCacheKey)this._impactCache.set(cacheKey,structuredClone(val));
      return val;
    };
    // Continuations remain bounded at 25 affected or 10 tests per call.
    const nextCursor=(type,offset)=>offset===null?null:`${type}:${s.revision}:${scope}:${offset}`;
    res.pagination.affected.next_cursor=nextCursor('a',res.pagination.affected.next_offset);
    res.pagination.related_tests.next_cursor=nextCursor('t',res.pagination.related_tests.next_offset);
    // Always-On uses this one-call triage response for risky or multi-module work.
    // Preserve risk, uncertainty, source freshness, and total counts. Never imply
    // this bounded preview is complete coverage.
    if(summary){
      return cachePut({
        revision:s.revision,
        changed:res.changed,
        risk:res.risk,
        signals:res.signals,
        affected:res.affected.slice(0,8).map(({kind,path,label})=>({kind,path,label})),
        affected_total:res.affected_total,
        related_tests:res.related_tests.slice(0,5),
        related_tests_total:res.related_tests_total,
        fallback_test_candidates:res.fallback_test_candidates.slice(0,3),
        coverage:{...res.coverage,output_bounded:true},
        uncertainty:res.uncertainty,
        incomplete_index:s.skipped.length>0,
        summary:true,
      });
    }
    const impactTokens=analyzeWorkspaceTokens(s.index,res.changed);
    const affectedPaths=new Set([...res.changed,...res.affected.map(a=>a.path).filter(Boolean)]);
    const fileBytes=new Map(s.index.files.map(f=>[f.path,f.bytes]));
    let rawScopeBytes=0;
    for(const p of affectedPaths) rawScopeBytes+=fileBytes.get(p)||0;
    if(compact){
      // Never shorten risk/uncertainty language to a misleading ellipsis.
      if(Array.isArray(res.affected)){
        res.affected=res.affected.map(({kind,path,label,basis})=>({
          kind,path,...(label&&label!==path?{label}:{}),basis
        }));
      }
      if(res.coverage){
        delete res.coverage.graph_nodes_visited;
        delete res.coverage.traversal_depth;
      }
      if(res.signals&&res.signals.length>2) res.signals=res.signals.slice(0,2);
      if(res.fallback_test_candidates&&res.related_tests.length>0) delete res.fallback_test_candidates;
      if(res.entry_point_review&&(!res.entry_point_review.entry_points||res.entry_point_review.entry_points.length===0)) delete res.entry_point_review;
      if(res.barrel_consumers&&Object.keys(res.barrel_consumers).length===0) delete res.barrel_consumers;
      if(res.direct_importers&&Object.keys(res.direct_importers).length===0) delete res.direct_importers;
      if(res.heuristic_test_candidates&&res.heuristic_test_candidates.length===0) delete res.heuristic_test_candidates;
      if(res.direct_dependencies&&res.direct_dependencies.length===0) delete res.direct_dependencies;
    }
    const isLargeScope=(res.affected_total>=6||(res.changed.length+res.affected_total)>=8);
    const payload={
      revision:s.revision,
      ...res,
      estimated_source_tokens_affected:impactTokens.changed_files_tokens,
      source_token_estimate_only:true,
      incomplete_index:s.skipped.some(x=>x==='index_limit_exceeded'||x==='index_byte_budget_exceeded'),
      ...(isLargeScope?{
        teamwork_advisory:{
          large_scope:true,
          recommendation:'Consider native parallel assistance only if available and approved by the user. Do not assume /teamwork, /swarm, /boost or @subagent is enabled.',
          capability_confirmed:false,
          user_approval_required:true,
          automatic_worker_launch:false,
          affected_count:res.affected_total,
          risk:res.risk,
        }
      }:{}),
      ...(compact?{compact:true}:{}),
    };
    this.store.recordTelemetry(s.wsId,{toolName:'pilah_impact',action:'impact',rawScopeTokens:estimateTokens(rawScopeBytes),responseTokens:estimateTokens(JSON.stringify(payload)),scanStats:s.scan_stats});
    return cachePut(payload);
  }
  verify({workspace,operation='plan',criteria=[],changed=[],worker_name,artifact,allow_stale,persist_plan=false,plan_id=null,task_id=null}={}){
    const compact=getCompactMode();
    const s=this.sync(workspace,{verifyIntegrity:true});
    if(!s.source_integrity_complete&&operation!=='plan')throw new Error('Source integrity incomplete; verification cannot make a freshness claim');
    if(operation==='review'){
      const packet=buildReviewPacket(this.store,s,changed,compact);
      return {...packet,review_context_sha:'sha256:'+sha256(JSON.stringify(packet))};
    }
    if(operation==='plan'){
      validateChangedPaths(changed);
      let plannedCriteria=criteria;
      if(plan_id!==null){
        if(persist_plan!==true||!Array.isArray(criteria)||criteria.length!==0)throw new Error('Reissue plan requires persist_plan=true and no replacement criteria');
        const saved=this.store.get('SELECT * FROM acceptance_plans WHERE workspace_id=? AND id=?',s.wsId,plan_id);
        if(!saved||sha256(saved.criteria_json)!==saved.manifest_sha)throw new Error('Unknown or invalid prior acceptance plan');
        plannedCriteria=JSON.parse(saved.criteria_json);
        if(!Array.isArray(plannedCriteria)||plannedCriteria.length===0||plannedCriteria.length>40)throw new Error('Invalid prior plan');
        const priorBinding=this.store.get('SELECT task_id FROM task_acceptance_plans WHERE plan_id=? AND workspace_id=?',plan_id,s.wsId);
        if(priorBinding&&priorBinding.task_id!==task_id)throw new Error('Reissued acceptance plan must retain its original task binding');
        if(plannedCriteria.some(c=>c.source_revision && c.source_revision!==s.revision))
          throw new Error('The prior plan pins a different source_revision; create a new reviewed plan with an explicit updated revision');
      }
      const plan=planVerification({index:s.index,impact:analyzeImpact(this.store,s.wsId,s.root,{changed}),criteria:plannedCriteria,compact});
      if(plan_id!==null){
        plan.reissued_from=plan_id;
        plan.warning='A reissued plan retains the prior required scenarios but does not prove they were executed on current code. Rerun native tests and review new evidence.';
      }
      if(compact){
        // Preserve named unknowns and required checks; drop only verbose notes.
        if(plan.checks) delete plan.checks.note;
      }
      // Persist acceptance scope only on explicit opt-in; plans may contain
      // user-authored requirements and are therefore private local content.
      if(persist_plan===true){
        if(plan.criteria.length===0)throw new Error('Cannot persist an empty acceptance plan');
        const binding=task_id?validateTaskPlanScope(this.store,s.wsId,task_id,plan.criteria):null;
        if(plan_id!==null&&task_id){
          const previous=this.store.get('SELECT task_id FROM task_acceptance_plans WHERE plan_id=? AND workspace_id=?',plan_id,s.wsId);
          if(previous&&previous.task_id!==task_id)throw new Error('Reissued acceptance plan task binding mismatch');
        }
        const id=uniqueId('apl');
        const manifest=JSON.stringify(plan.criteria);
        this.store.run('INSERT INTO acceptance_plans(id,workspace_id,revision_id,manifest_sha,criteria_json,created_at) VALUES(?,?,?,?,?,?)',
          id,s.wsId,s.revision,sha256(manifest),manifest,new Date().toISOString());
        if(binding)this.store.run('INSERT INTO task_acceptance_plans(plan_id,task_id,workspace_id,linked_at) VALUES(?,?,?,?)',
          id,binding.task_id,s.wsId,new Date().toISOString());
        this.store.run('DELETE FROM acceptance_plans WHERE workspace_id=? AND id NOT IN (SELECT id FROM acceptance_plans WHERE workspace_id=? ORDER BY created_at DESC LIMIT 30)',s.wsId,s.wsId);
        plan.plan_id=id;plan.scope_bound=true;plan.scope_persisted=true;
      }else{plan.plan_id=null;plan.scope_bound=false;plan.scope_persisted=false;}
      return {revision:s.revision,...plan,...(compact?{compact:true}:{})};
    }
    if(operation==='assess'){
      const res=assessVerification(this.store,s.wsId,s.root,s.revision,criteria,{planId:plan_id});
      if(compact){
        if(res.limits){
          res.limits=['Report origin unverified','No independent release evidence','Untested behaviors out of scope',
            ...(!res.scope_bound?['Acceptance scope is unbound; omitted planned scenarios cannot be detected']:[])];
        }
        res.compact=true;
      }
      return res;
    }
    if(operation==='assess_semantic'||operation==='assess_browser'){
      if(typeof artifact!=='string'||!artifact)throw Error('Required relative evidence artifact path');
      const full=safeFile(s.root,artifact),stat=fs.statSync(full);
      if(!stat.isFile()||stat.size>1024*1024)throw Error('Evidence artifact exceeds 1 MiB');
      const bytes=fs.readFileSync(full);
      let report;
      try{report=JSON.parse(bytes.toString('utf8'))}catch{throw Error('Invalid semantic/browser evidence JSON')}
      let result;
      if(operation==='assess_semantic'){
        result=evaluateSemanticClaims(report);
        if(result.revision!==s.revision)result={...result,report_status:'stale',release_verified:false};
      }else if(report?.schema!=='pilah-browser-evidence-v1'&&(Array.isArray(report?.captures)||Array.isArray(report?.contrastAudits))){
        result=assessVisualQaReport(report);
      }else{
        const checkList=[];
        for(const a of Array.isArray(report?.artifacts)?report.artifacts.slice(0,40):[]){
          if(typeof a?.path!=='string'||!a.path)continue;
          try{
            const source=safeFile(s.root,a.path),info=fs.statSync(source);
            if(!info.isFile()||info.size>4*1024*1024)continue;
            checkList.push({reference:a.reference,sha256:sha256(fs.readFileSync(source)),intact:true});
          }catch{}
        }
        result=assessBrowserEvidence(report,{expectedRevision:s.revision,artifactChecks:checkList});
      }
      // Local semantic/browser reports are never independent proof of execution.
      const recordStatus='inconclusive';
      const evidenceId=uniqueId('ev');
      this.store.run('INSERT INTO evidence VALUES(?,?,?,?,?,?,?,?,?,?)',
        evidenceId,s.wsId,s.revision,report?.scenario_id||'semantic-review',recordStatus,operation,artifact,sha256(bytes),
        JSON.stringify({trust:'unattested-local-report',release_verified:false,summary:result.report_status||result.status,artifact_sha256:sha256(bytes)}),
        new Date().toISOString());
      return {revision:s.revision,evidence_id:evidenceId,...result,current_revision:s.revision,verification_verdict:'inconclusive',
        note:'The evidence artifact is parsed and hashed locally; reported execution is not independently authenticated.'};
    }
    if(operation==='assess_release'){
      if(typeof artifact!=='string'||!artifact)throw Error('Required relative release manifest');
      const source=safeFile(s.root,artifact);
      const manifestData=readSafeJsonFile(source,{maxBytes:1024*1024});
      if(!manifestData.ok)throw Error('Invalid or unsafe release manifest: '+manifestData.reason);
      const document=manifestData.value;
      const diagnostics=[];
      const describe=(kind,read)=>{
        if(read.ok||read.reason==='missing')return;
        const help=read.reason==='unsafe_mode'?'group/world writable; apply chmod 600':
          read.reason==='symlink_parent'||read.reason==='symlink'||read.reason==='unsafe_type'?'symlink or unsafe file':
          read.reason==='too_large'?'exceeds 64 KiB':
          read.reason==='invalid_json'?'invalid JSON':'unreadable or invalid';
        diagnostics.push('Local '+kind+' config rejected ('+help+').');
      };
      const configDir=path.join(getHomeDir(),'.config','pilah');
      const trustCandidates=[path.join(configDir,'trusted-evaluators.json'),path.join(getHomeDir(),'.config','a2a','trusted-evaluators.json'),path.join(getHomeDir(),'.config','verifykit','trusted-evaluators.json')];
      const trustFile=trustCandidates.find(file=>fs.existsSync(file))||trustCandidates[0];
      const trustRead=readSafeJsonFile(trustFile,{maxBytes:65536,checkParentDir:true,requirePrivateMode:true});
      describe('trusted-evaluators',trustRead);
      const trustKeys=trustRead.ok?trustRead.value:{};
      // Frozen user-controlled scope; never read acceptance definitions from generated app.
      const scopeCandidates=[path.join(configDir,'acceptance-registry.json'),path.join(getHomeDir(),'.config','a2a','acceptance-registry.json'),path.join(getHomeDir(),'.config','verifykit','acceptance-registry.json')];
      const scopeFile=scopeCandidates.find(file=>fs.existsSync(file))||scopeCandidates[0];
      const scopeRead=readSafeJsonFile(scopeFile,{maxBytes:65536,checkParentDir:true,requirePrivateMode:true});
      describe('acceptance-registry',scopeRead);
      const pinned=scopeRead.ok?scopeRead.value:null;
      const requiredScenarios=['pilah-acceptance-registry-v1','a2a-acceptance-registry-v1'].includes(pinned?.schema)&&Array.isArray(pinned.scenarios)?pinned.scenarios:null;
      if(scopeRead.ok&&!requiredScenarios)diagnostics.push('Local acceptance-registry config rejected (invalid schema).');
      const evaluation=assessRelease(document,{trustKeys,requiredScenarios});
      if(diagnostics.length)evaluation.limits.push(...diagnostics);
      if(document.revision!==s.revision){
        evaluation.verdict='blocked';evaluation.release_ready=false;
        evaluation.blockers.push({reason:'Current workspace snapshot differs from submitted release manifest'});
      }
      const evidenceId=uniqueId('ev'),bytes=manifestData.bytes;
      this.store.run('INSERT INTO evidence VALUES(?,?,?,?,?,?,?,?,?,?)',evidenceId,s.wsId,s.revision,'release-readiness',
        evaluation.release_ready?'passed':'inconclusive','signed-release-evaluation',artifact,sha256(bytes),
        JSON.stringify({trust:'public-key-verified-issuer-claim',release_ready:evaluation.release_ready,signature_evidence:evaluation.scenarios.results.reduce((n,x)=>n+x.signature_verified_evidence,0)}),new Date().toISOString());
      return {revision:s.revision,evidence_id:evidenceId,...evaluation,
        limitations:[...evaluation.limits,'User-pinned public key is read only from local PILAH config; the plugin does not create or trust keys from project source']};
    }
    if(operation==='verify_handoff'||operation==='handoff'){
      validateChangedPaths(changed);
      const res=verifyHandoff(this.store,s.wsId,s.root,s.revision,{worker_name,changed,artifact,criteria,allow_stale});
      if(compact) res.compact=true;
      return res;
    }
    throw new Error('Unknown verify operation');
  }
  #resolveActiveConversationId(){
    try{
      const sf=path.join(this.store.base,'active-session.json');
      const d=readSafeJsonFile(sf,{maxBytes:128*1024});
      if(d.ok&&d.value.latest?.conversationId)return d.value.latest.conversationId;
    }catch{}
    return process.env.ANTIGRAVITY_CONVERSATION_ID||'default';
  }
  evidence({workspace,operation='list',id,limit=20,title,root_cause='',paths=[],criteria=[],evidence_ids=[],hypothesis,experiment,incident_id,conversation_id,parent_conversation_id,role,progress_log,audit,question,summary,status,artifact_name,artifact_path,v1,v2,task_summary,completed,next_steps,decisions,pending_tests,tool_family='other',error_hint='',error_class,retry_count=0,persist_rca=false,confirm_deletion=false,hypothesis_id,parent_hypothesis_id=null,predicted_observation,disconfirming_test,expected_criterion_id,plan_id=null,experiment_outcome,observation}={}){
    const compact=getCompactMode();
    const isReadOnly=operation==='tool_recovery'||operation==='model_recovery'||operation==='task_start'||operation==='task_checkpoint'||operation==='task_status'||operation==='task_handoff'||operation==='task_context_restore'||operation==='task_loop_check'||operation==='list'||operation==='runs'||operation==='incidents'||operation==='hypotheses'||operation==='side_questions'||operation==='side-questions'||operation==='artifact_versions'||operation==='artifact-versions'||operation==='artifact_diff'||operation==='artifact-diff';
    // Freshness is a security-relevant claim: never reuse cached revision metadata
    // when presenting test evidence or historical run freshness.
    const needsLiveRevision=['list','runs','model_recovery','save_checkpoint','incidents','record_incident','add_hypothesis','assess_hypothesis','hypotheses','task_context_capture','task_loop_check','audit'].includes(operation);
    const s=needsLiveRevision?this.sync(workspace,{verifyIntegrity:true}):(isReadOnly?this.resolveMeta(workspace):this.sync(workspace));
    if(needsLiveRevision&&s.source_integrity_complete===false)throw new Error('Source integrity incomplete; evidence freshness cannot be verified');
    const wsId=s.wsId;
    if(operation==='audit'){
      const packet=buildReviewPacket(this.store,s,[],compact);
      const reviewContextSha='sha256:'+sha256(JSON.stringify(packet));
      const result=auditTaskReview(this.store,wsId,s.root,s.revision,{
        taskId:id,planId:plan_id,audit,reviewContextSha,reviewPacketRevision:packet.revision,
        activeConversationId:this.#resolveActiveConversationId()
      });
      return {...result,...(compact?{compact:true}:{})};
    }
    if(operation==='task_context_capture')return captureTaskContext(this.store,wsId,s.root,{taskId:id,expectedVersion:v1,sourceRevision:s.revision,paths});
    if(operation==='task_context_restore')return restoreTaskContext(this.store,wsId,s.root,{taskId:id,currentRevision:s.revision});
    if(operation==='task_loop_check'){
      const activity=analyzeTaskActivity(this.store,wsId,{taskId:id});
      const integrity_assessment=assessTaskIntegrity(this.store,wsId,{taskId:id,currentRevision:s.revision});
      const rows=this.store.all('SELECT tool_name,kind,target_hash,outcome FROM task_activity WHERE task_id=? ORDER BY created_at DESC LIMIT 30',id);
      const tool_loop_guard=detectToolCallLoop(rows.slice().reverse().map(r=>({tool:r.tool_name,args:{kind:r.kind,target_hash:r.target_hash},status:r.outcome})));
      return {...activity,tool_loop_guard,integrity_assessment};
    }
    if(operation==='task_start')return startTask(this.store,wsId,{goal:task_summary,conversationId:conversation_id||null,phase:['planning','research','implementation','verification','handoff'].includes(status)?status:'planning',acceptanceCriteria:criteria.slice(0,12)});
    if(operation==='task_checkpoint')return checkpointTask(this.store,wsId,{taskId:id,expectedVersion:v1,sourceRevision:s.revision,phase:['planning','research','implementation','verification','handoff'].includes(status)?status:undefined,completed,pending:pending_tests,decisions,nextAction:next_steps?.[0],status:['in_progress','blocked','completed','cancelled'].includes(status)?status:undefined,progressLog:progress_log});
    if(operation==='task_status')return getTask(this.store,wsId,{taskId:id,conversationId:conversation_id||null});
    if(operation==='task_handoff')return linkTaskAgent(this.store,wsId,{taskId:id,conversationId:conversation_id,parentConversationId:parent_conversation_id||null,role:role==='reviewer'?'reviewer':'worker'});
    if(operation==='tool_recovery')return classifyNativeToolFailure({error_class,error_hint,tool_family,retry_count});
    if(operation==='save_checkpoint'){
      if(!conversation_id)throw new Error('Explicit conversation_id is required to avoid cross-session checkpoint attribution');
      const conv=conversation_id;
      const saved=saveRecoveryCheckpoint(this.store,wsId,{
        conversationId:conv,revision:s.revision,taskSummary:task_summary,
        completed,nextSteps:next_steps,decisions,pendingTests:pending_tests
      });
      return {...saved,warning:'Notes are locally stored, not verified task completion; do not put secrets in checkpoints.'};
    }
    if(operation==='model_recovery'){
      return {...recoveryStatus(this.store,wsId,{
        conversationId:conversation_id||null,currentRevision:s.revision
      }),current_revision:s.revision};
    }
    if(operation==='list')return {revision:s.revision,...listEvidence(this.store,wsId,s.root,s.revision,{limit,id}),...(compact?{compact:true}:{})};
    if(operation==='runs')return {revision:s.revision,runs:this.store.all('SELECT id,revision_id,verdict,criteria_json,created_at FROM runs WHERE workspace_id=? ORDER BY created_at DESC LIMIT ?',wsId,Math.max(1,Math.min(50,Number(limit)||20))).map(x=>({...x,fresh:x.revision_id===s.revision,criteria:JSON.parse(x.criteria_json),criteria_json:undefined})),...(compact?{compact:true}:{})};
    if(operation==='incidents')return {...listRcaIncidents(this.store,wsId,s.revision,compact?Math.min(8,Number(limit)||20):limit),...(compact?{compact:true}:{})};
    if(operation==='record_incident')return {...recordRcaIncident(this.store,wsId,s.root,s.revision,{title,root_cause,paths,criteria,evidence_ids,persist_rca}),...(compact?{compact:true}:{})};
    if(operation==='add_hypothesis')return {...addRcaHypothesis(this.store,wsId,s.revision,{
      hypothesis,experiment,incident_id,parent_hypothesis_id,predicted_observation,disconfirming_test,expected_criterion_id,plan_id,persist_rca
    }),...(compact?{compact:true}:{})};
    if(operation==='assess_hypothesis')return {...assessRcaHypothesis(this.store,wsId,s.root,s.revision,{
      hypothesis_id,experiment_outcome,observation,evidence_ids,persist_rca
    }),...(compact?{compact:true}:{})};
    if(operation==='hypotheses')return {...listRcaHypotheses(this.store,wsId,s.root,s.revision,compact?Math.min(8,Number(limit)||20):limit,incident_id||null),...(compact?{compact:true}:{})};
    if(operation==='delete_incident')return deleteRcaIncident(this.store,wsId,{incident_id,persist_rca,confirm_deletion});
    if(operation==='side_questions'||operation==='side-questions'){
      const items=this.store.listSideQuestions({workspaceId:wsId,parentConversationId:parent_conversation_id,conversationId:conversation_id||id,limit});
      return {workspace:s.root,count:items.length,items,...(compact?{compact:true}:{})};
    }
    if(operation==='record_side_question'||operation==='record-side-question'){
      const cid=conversation_id||id;
      const qText=question||title;
      if(!cid||!qText)throw new Error('conversation_id (or id) and question (or title) are required to record a side question');
      const record=this.store.recordSideQuestion({
        workspaceId:wsId,
        conversationId:cid,
        parentConversationId:parent_conversation_id||null,
        title:title||null,
        question:qText,
        summary:summary||null,
        status:status||'resolved'
      });
      return {status:'recorded',side_question:record,...(compact?{compact:true}:{})};
    }
    if(operation==='artifact_versions'||operation==='artifact-versions'){
      const convId=conversation_id||id||this.#resolveActiveConversationId();
      const items=this.store.listArtifactVersions({workspaceId:wsId,conversationId:convId,artifactName:artifact_name,limit});
      return {conversation_id:convId,artifact_name:artifact_name||null,count:items.length,versions:items,...(compact?{compact:true}:{})};
    }
    if(operation==='artifact_diff'||operation==='artifact-diff'){
      const convId=conversation_id||id||this.#resolveActiveConversationId();
      if(!artifact_name)throw new Error('artifact_name is required for artifact_diff');
      const diffRes=this.store.getArtifactDiff({workspaceId:wsId,conversationId:convId,artifactName:artifact_name,v1,v2});
      return {conversation_id:convId,...(diffRes||{artifact_name,v1,v2,diff:''}),...(compact?{compact:true}:{})};
    }
    if(operation==='snapshot_artifact'||operation==='snapshot-artifact'){
      const convId=conversation_id||id;
      if(!convId)throw new Error('Explicit conversation_id is required for an artifact snapshot');
      if(!artifact_path&&!artifact_name)throw new Error('artifact_path or artifact_name is required');
      const targetPath=artifact_path
        ? (path.isAbsolute(artifact_path)?artifact_path:path.resolve(s.root,artifact_path))
        : path.join(getHomeDir(),'.gemini','antigravity','brain',convId,artifact_name);
      // Absolute path identity, including macOS /private aliases and case normalization,
      // must be verified against this authorized workspace rather than process.cwd().
      const absolute=path.resolve(targetPath);
      const inWorkspace=isSameOrDescendantPath(s.root,absolute)&&!isSamePath(s.root,absolute);
      if(!inWorkspace){
        const sessionFile=path.join(this.store.base,'active-session.json');
        let latest=null;
        try{const d=readSafeJsonFile(sessionFile,{maxBytes:128*1024});latest=d.ok?d.value.latest:null}catch{}
        if(latest?.conversationId!==convId || !Array.isArray(latest.workspacePaths)
            || !latest.workspacePaths.some(w=>{try{return requireAuthorizedWorkspace(w)===s.root}catch{return false}})){
          throw new Error('Brain artifact does not belong to the active authorized workspace/session');
        }
      }
      const snap=this.store.snapshotArtifact({workspaceId:wsId,conversationId:convId,artifactPath:targetPath,workspaceRoot:s.root});
      return {status:'snapshotted',snapshot:snap,...(compact?{compact:true}:{})};
    }
    throw new Error('Unknown evidence operation');
  }
}
export function guardedCall(fn,args){try{return fn(args||{})}catch(e){return {status:'error',message:cleanError(e),retryable:false}}}
