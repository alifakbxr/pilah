import { Database } from './sqlite-compat.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {dataDir,legacyDataDirs,sha256,safeArtifactPath,MAX_ARTIFACT_BYTES,realpathIfExists,readSafeBytesFile,getHomeDir,isSamePath,requireAuthorizedWorkspace} from './security.mjs';

const DDL=fs.readFileSync(new URL('../schemas/database.sql',import.meta.url),'utf8');
const SCHEMA_VERSION=3;

function splitSqlDefinitions(source){
  const parts=[];let start=0,depth=0,quote=null;
  for(let i=0;i<source.length;i++){
    const ch=source[i];
    if(quote){
      if(ch===quote){
        if(source[i+1]===quote){i++;continue;}
        quote=null;
      }else if(quote===']'&&ch===']')quote=null;
      continue;
    }
    if(ch==="'"||ch=='"'||ch==='\x60'){quote=ch;continue;}
    if(ch==='['){quote=']';continue;}
    if(ch==='('){depth++;continue;}
    if(ch===')'){depth--;continue;}
    if(ch===','&&depth===0){parts.push(source.slice(start,i).trim());start=i+1;}
  }
  const tail=source.slice(start).trim();if(tail)parts.push(tail);
  return parts;
}

function declaredSchemaColumns(ddl){
  const clean=ddl.replace(/^\s*--.*$/gm,'');
  const tables=new Map();
  const re=/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([\s\S]*?)\)\s*;/gi;
  for(const match of clean.matchAll(re)){
    const columns=[];
    for(const definition of splitSqlDefinitions(match[2])){
      if(/^(?:CONSTRAINT|PRIMARY|UNIQUE|CHECK|FOREIGN)\b/i.test(definition))continue;
      const column=/^([A-Za-z_][A-Za-z0-9_]*)\s+([\s\S]+)$/.exec(definition);
      if(column)columns.push({name:column[1],definition});
    }
    tables.set(match[1],columns);
  }
  return tables;
}

const DECLARED_COLUMNS=declaredSchemaColumns(DDL);

export class Store {
  constructor(base=dataDir()) {
    this.base=path.resolve(base);
    // Never chmod a broad/shared directory if a mistaken environment override
    // points storage at HOME, /tmp, filesystem root or an app configuration root.
    // Treat both the OS account home and overridden HOME/USERPROFILE as protected;
    // never chmod a user's home directory due to an environment override.
    const homes=new Set([os.homedir(),getHomeDir()]);
    const unsafe=[path.parse(this.base).root,os.tmpdir(),...[...homes].flatMap(home=>[
      home,path.join(home,'.config'),path.join(home,'.gemini'),path.join(home,'.gemini','antigravity')
    ])];
    if(unsafe.some(p=>isSamePath(p,this.base)))throw new Error('PILAH data directory must be a dedicated private directory');
    fs.mkdirSync(this.base,{recursive:true,mode:0o700});
    const dataStat=fs.lstatSync(this.base);
    if(dataStat.isSymbolicLink()||!dataStat.isDirectory())throw new Error('PILAH data directory must be a real directory');
    if(process.platform!=='win32'&&(dataStat.mode&0o002)!==0)throw new Error('PILAH data directory cannot be world-writable');
    try{fs.chmodSync(this.base,0o700)}catch{}
    const pilahFile=path.join(this.base,'pilah.sqlite');
    const rejectUnsafeDbPath=(file)=>{
      let st;try{st=fs.lstatSync(file)}catch(e){if(e.code==='ENOENT')return;throw e}
      if(st.isSymbolicLink()||!st.isFile())throw new Error('Unsafe PILAH database file type');
    };
    // Only the canonical user store may import global legacy data. Hooks
    // pass their resolved dataDir explicitly, so compare the resolved path
    // rather than relying on arguments.length; custom embedded/test stores stay
    // isolated from user databases.
    const globalLegacyFiles=isSamePath(this.base,dataDir())
      ? [...new Set([
          ...legacyDataDirs().flatMap(dir=>[
            path.join(dir,'pilah.sqlite'),
            path.join(dir,'a2a.sqlite'),
            path.join(dir,'verifykit.sqlite')
          ]),
          // Before the shared-store fix, the MCP process could select the
          // host-provided PLUGIN_DATA directory while hooks used ~/.config.
          // Treat that old plugin-private database as a read-only migration
          // source when the canonical target does not yet exist.
          ...(!process.env.PILAH_DATA_DIR?.trim()&&process.env.PLUGIN_DATA?.trim()
            ? [path.join(path.resolve(process.env.PLUGIN_DATA),'pilah.sqlite')]
            : [])
        ])]
      : [];
    const legacyFiles=[
      path.join(this.base,'a2a.sqlite'),
      path.join(this.base,'verifykit.sqlite'),
      ...globalLegacyFiles
    ].filter((file,index,all)=>file!==pilahFile&&all.indexOf(file)===index);
    for(const file of [pilahFile,pilahFile+'-wal',pilahFile+'-shm',...legacyFiles,...legacyFiles.flatMap(file=>[file+'-wal',file+'-shm'])])rejectUnsafeDbPath(file);
    if(!fs.existsSync(pilahFile)){
      const source=legacyFiles.find(file=>fs.existsSync(file));
      if(source){
        try{
          const src=new Database(source,{readOnly:true});
          try{src.prepare('VACUUM INTO ?').run(pilahFile)}finally{src.close()}
        }catch{
          throw new Error('Existing local database could not be migrated safely; the original database was left unchanged');
        }
      }
    }
    this.file=pilahFile;
    this.db=new Database(this.file);
    this.db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000; PRAGMA trusted_schema=OFF;');
    this.#migrateSchema();
    try{fs.chmodSync(this.file,0o600)}catch{}
  }
  #migrateSchema(){
    // The metadata marker used by older releases was stuck at "1" even as
    // the schema kept evolving. Never trust that marker alone: reconcile the
    // actual table definitions against the canonical schema before opening
    // the rest of the store.
    this.db.exec("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    const metaVersion=Number(this.db.prepare("SELECT value FROM meta WHERE key='schema_version'").get()?.value||0);
    const pragmaVersion=Number(this.db.prepare('PRAGMA user_version').get()?.user_version||0);
    if(!Number.isSafeInteger(metaVersion)||!Number.isSafeInteger(pragmaVersion)||
       metaVersion>SCHEMA_VERSION||pragmaVersion>SCHEMA_VERSION){
      throw new Error(`PILAH database schema is newer than this runtime (meta=${metaVersion}, sqlite=${pragmaVersion}, runtime=${SCHEMA_VERSION})`);
    }
    this.db.exec('BEGIN IMMEDIATE');
    let active=true;
    try{
      for(const [table,columns] of DECLARED_COLUMNS){
        const exists=this.db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?").get(table);
        if(!exists)continue;
        const current=new Set(this.db.prepare(`PRAGMA table_info("${table}")`).all().map(row=>row.name));
        for(const column of columns){
          if(current.has(column.name))continue;
          if(column.definition.toUpperCase().includes('PRIMARY KEY')||column.definition.toUpperCase().includes(' UNIQUE')){
            throw new Error(`PILAH schema migration cannot safely add missing key column ${table}.${column.name}; database preserved`);
          }
          this.db.exec(`ALTER TABLE "${table}" ADD COLUMN ${column.definition}`);
          current.add(column.name);
        }
      }
      this.db.exec(DDL);
      for(const [table,columns] of DECLARED_COLUMNS){
        const current=new Set(this.db.prepare(`PRAGMA table_info("${table}")`).all().map(row=>row.name));
        const missing=columns.filter(column=>!current.has(column.name)).map(column=>column.name);
        if(missing.length)throw new Error(`PILAH schema validation failed for ${table}: missing ${missing.join(', ')}`);
      }
      this.db.prepare("INSERT INTO meta(key,value) VALUES('schema_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(SCHEMA_VERSION));
      this.db.exec(`PRAGMA user_version=${SCHEMA_VERSION}`);
      this.db.exec('COMMIT');active=false;
    }catch(error){
      if(active){try{this.db.exec('ROLLBACK')}catch{}}
      throw error;
    }
  }
  close(){this.db.close()}
  get(sql,...params){return this.db.prepare(sql).get(...params)}
  all(sql,...params){return this.db.prepare(sql).all(...params)}
  run(sql,...params){return this.db.prepare(sql).run(...params)}
  transaction(fn){
    let active=false;
    this.db.exec('BEGIN IMMEDIATE');
    active=true;
    try{
      const result=fn();
      this.db.exec('COMMIT');
      active=false;
      return result;
    }catch(e){
      if(active){try{this.db.exec('ROLLBACK')}catch{}}
      throw e;
    }
  }
  register(ws){const canonical=realpathIfExists(ws);let id=sha256(canonical).slice(0,24);this.run('INSERT OR IGNORE INTO workspaces(id,canonical_path,created_at) VALUES(?,?,?)',id,canonical,new Date().toISOString());return id}
  latest(wsId){
    const active=this.get('SELECT r.* FROM workspaces w JOIN revisions r ON r.id=w.current_revision_id WHERE w.id=? AND r.workspace_id=?',wsId,wsId);
    if(active) return active;
    return this.get('SELECT * FROM revisions WHERE workspace_id=? ORDER BY created_at DESC LIMIT 1',wsId);
  }
  insertRevision(wsId,snapshot,git,env){
    const id=sha256(wsId+':'+snapshot).slice(0,32);
    const now=new Date().toISOString();
    this.run('INSERT INTO revisions(id,workspace_id,git_head,snapshot_sha,environment_json,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET created_at=excluded.created_at, git_head=excluded.git_head',id,wsId,git||null,snapshot,JSON.stringify(env),now);
    this.run('UPDATE workspaces SET current_revision_id=? WHERE id=?',id,wsId);
    return id;
  }
  persistIndex(wsId,rev,files,nodes,edges,{inTransaction=false}={}){
    const persist=()=>{
      const existingFiles=new Map(this.all('SELECT path,content_sha,bytes,mtime_ms,ctime_ms FROM files WHERE workspace_id=?',wsId).map(r=>[r.path,r]));
      const incomingFiles=new Map(files.map(f=>[f.path,f]));
      const delFile=this.db.prepare('DELETE FROM files WHERE workspace_id=? AND path=?');
      const upsertFile=this.db.prepare('INSERT INTO files(workspace_id,path,content_sha,language,bytes,revision_id,mtime_ms,ctime_ms) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(workspace_id,path) DO UPDATE SET content_sha=excluded.content_sha,language=excluded.language,bytes=excluded.bytes,revision_id=excluded.revision_id,mtime_ms=excluded.mtime_ms,ctime_ms=excluded.ctime_ms');
      for(const p of existingFiles.keys()) if(!incomingFiles.has(p)) delFile.run(wsId,p);
      for(const x of files){
        const prev=existingFiles.get(x.path);
        const mtime=x.mtime_ms??null,ctime=x.ctime_ms??null;
        if(!prev || prev.content_sha!==x.hash || prev.bytes!==x.bytes || prev.mtime_ms!==mtime || prev.ctime_ms!==ctime){
          upsertFile.run(wsId,x.path,x.hash,x.language,x.bytes,rev,mtime,ctime);
        }
      }

      const existingNodes=new Map(this.all('SELECT id,kind,label,file_path,line,basis FROM nodes WHERE workspace_id=?',wsId).map(r=>[r.id,r]));
      const incomingNodes=new Map(nodes.map(n=>[n.id,n]));
      const delNode=this.db.prepare('DELETE FROM nodes WHERE workspace_id=? AND id=?');
      const upsertNode=this.db.prepare('INSERT INTO nodes(workspace_id,id,kind,label,file_path,line,basis,revision_id) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(workspace_id,id) DO UPDATE SET kind=excluded.kind,label=excluded.label,file_path=excluded.file_path,line=excluded.line,basis=excluded.basis,revision_id=excluded.revision_id');
      for(const id of existingNodes.keys()) if(!incomingNodes.has(id)) delNode.run(wsId,id);
      for(const x of nodes){
        const prev=existingNodes.get(x.id);
        const fp=x.path||null, ln=x.line||null, basis=x.basis||'source';
        if(!prev || prev.kind!==x.kind || prev.label!==x.label || prev.file_path!==fp || prev.line!==ln || prev.basis!==basis){
          upsertNode.run(wsId,x.id,x.kind,x.label,fp,ln,basis,rev);
        }
      }

      const existingEdgeIds=new Set(this.all('SELECT id FROM edges WHERE workspace_id=?',wsId).map(r=>r.id));
      const incomingEdgeIds=new Set(edges.map(e=>e.id));
      const delEdge=this.db.prepare('DELETE FROM edges WHERE workspace_id=? AND id=?');
      const insEdge=this.db.prepare('INSERT OR IGNORE INTO edges(workspace_id,id,source,target,kind,basis,state,source_file,revision_id) VALUES(?,?,?,?,?,?,?,?,?)');
      for(const id of existingEdgeIds) if(!incomingEdgeIds.has(id)) delEdge.run(wsId,id);
      for(const x of edges){
        if(!existingEdgeIds.has(x.id)){
          insEdge.run(wsId,x.id,x.from,x.to,x.kind,x.basis||'source',x.state||'observed',x.file||null,rev);
        }
      }
      this.run('UPDATE workspaces SET indexed_revision_id=? WHERE id=?',rev,wsId);
    };
    if(inTransaction)persist();else this.transaction(persist);
  }
  persistSnapshot(wsId,snapshot,git,env,files,nodes,edges){
    let revision;
    this.transaction(()=>{
      revision=this.insertRevision(wsId,snapshot,git,env);
      this.persistIndex(wsId,revision,files,nodes,edges,{inTransaction:true});
    });
    return revision;
  }
  persistIncrementalSnapshot(wsId,snapshot,git,env,changedFiles,changedPaths,deltaNodes,deltaEdges){
    let revision;
    this.transaction(()=>{
      revision=this.insertRevision(wsId,snapshot,git,env);
      const upsertFile=this.db.prepare('INSERT INTO files(workspace_id,path,content_sha,language,bytes,revision_id,mtime_ms,ctime_ms) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(workspace_id,path) DO UPDATE SET content_sha=excluded.content_sha,language=excluded.language,bytes=excluded.bytes,revision_id=excluded.revision_id,mtime_ms=excluded.mtime_ms,ctime_ms=excluded.ctime_ms');
      const delNodes=this.db.prepare('DELETE FROM nodes WHERE workspace_id=? AND file_path=?');
      const delEdges=this.db.prepare('DELETE FROM edges WHERE workspace_id=? AND source_file=?');
      const upsertNode=this.db.prepare('INSERT INTO nodes(workspace_id,id,kind,label,file_path,line,basis,revision_id) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(workspace_id,id) DO UPDATE SET kind=excluded.kind,label=excluded.label,file_path=excluded.file_path,line=excluded.line,basis=excluded.basis,revision_id=excluded.revision_id');
      const insEdge=this.db.prepare('INSERT OR IGNORE INTO edges(workspace_id,id,source,target,kind,basis,state,source_file,revision_id) VALUES(?,?,?,?,?,?,?,?,?)');
      for(const x of changedFiles){
        upsertFile.run(wsId,x.path,x.hash,x.language,x.bytes,revision,x.mtime_ms??null,x.ctime_ms??null);
      }
      for(const p of changedPaths){
        delNodes.run(wsId,p);
        delEdges.run(wsId,p);
      }
      for(const x of deltaNodes){
        upsertNode.run(wsId,x.id,x.kind,x.label,x.path||null,x.line||null,x.basis||'source',revision);
      }
      for(const x of deltaEdges){
        insEdge.run(wsId,x.id,x.from,x.to,x.kind,x.basis||'source',x.state||'observed',x.file||null,revision);
      }
      this.run('UPDATE workspaces SET indexed_revision_id=? WHERE id=?',revision,wsId);
    });
    return revision;
  }
  // Local privacy control: only rows associated with an explicitly authorized
  // workspace. Unscoped historical notes and project artifacts on disk remain untouched.
  workspaceDataCounts(workspace){
    const canonical=requireAuthorizedWorkspace(workspace);
    const row=this.get('SELECT id FROM workspaces WHERE canonical_path=?',canonical);
    const tables=['revisions','files','nodes','edges','evidence','runs','incidents','hypotheses',
      'rca_experiments','telemetry','side_questions','artifact_versions','model_recovery_state',
      'recovery_checkpoints','acceptance_plans','task_acceptance_plans','skill_usage','skill_recommendation_state','tasks','task_activity','task_reviews','task_verification_links'];
    const counts={};
    for(const table of tables)counts[table]=row?this.get(`SELECT COUNT(*) AS n FROM ${table} WHERE workspace_id=?`,row.id)?.n||0:0;
    counts.task_agents=row?this.get('SELECT COUNT(*) AS n FROM task_agents a JOIN tasks t ON t.id=a.task_id WHERE t.workspace_id=?',row.id)?.n||0:0;
    counts.task_checkpoints=row?this.get('SELECT COUNT(*) AS n FROM task_checkpoints c JOIN tasks t ON t.id=c.task_id WHERE t.workspace_id=?',row.id)?.n||0:0;
    return {registered:!!row,workspace_id:row?.id||null,counts,
      total_rows:Object.values(counts).reduce((a,b)=>a+b,0),
      limits:'Only workspace-scoped SQLite rows; does not delete source files, evidence artifacts on disk, trust grants, or unscoped historical entries.'};
  }
  purgeWorkspaceData(workspace,{confirmed=false}={}){
    if(confirmed!==true)throw Error('Workspace data purge requires explicit confirmation');
    const pre=this.workspaceDataCounts(workspace);
    if(!pre.registered)return {...pre,purged:false,reason:'Workspace has no stored records'};
    const tableOrder=['task_verification_links','task_reviews','task_acceptance_plans','acceptance_plans','revisions','files','nodes','edges','evidence',
      'runs','hypotheses','rca_experiments','incidents','telemetry','side_questions',
      'artifact_versions','model_recovery_state','recovery_checkpoints','skill_usage','skill_recommendation_state','tasks','task_activity'];
    this.transaction(()=>{
      for(const table of tableOrder)this.run(`DELETE FROM ${table} WHERE workspace_id=?`,pre.workspace_id);
      this.run('DELETE FROM workspaces WHERE id=?',pre.workspace_id);
    });
    return {purged:true,deleted_rows:pre.total_rows,workspace_id:pre.workspace_id,
      limits:pre.limits,follow_up:'If necessary, separately delete files you explicitly retained outside the SQLite store.'};
  }
  shouldInjectSkillRecommendation({workspaceId,conversationId,fingerprint}={}) {
    if(typeof workspaceId!=='string'||!this.get('SELECT id FROM workspaces WHERE id=?',workspaceId))
      throw new Error('Skill guidance requires a registered workspace');
    if(typeof conversationId!=='string'||! /^[A-Za-z0-9._:-]{1,128}$/.test(conversationId))
      throw new Error('Invalid conversation ID');
    if(typeof fingerprint!=='string'||! /^[a-f0-9]{64}$/.test(fingerprint))
      throw new Error('Invalid Skill recommendation fingerprint');
    const previous=this.get('SELECT fingerprint,injection_count FROM skill_recommendation_state WHERE workspace_id=? AND conversation_id=?',workspaceId,conversationId);
    if(previous?.fingerprint===fingerprint||(previous?.injection_count||0)>=8)return false;
    this.run(`INSERT INTO skill_recommendation_state(workspace_id,conversation_id,fingerprint,injection_count,updated_at)
      VALUES(?,?,?,?,?)
      ON CONFLICT(workspace_id,conversation_id) DO UPDATE SET
        fingerprint=excluded.fingerprint,injection_count=skill_recommendation_state.injection_count+1,updated_at=excluded.updated_at`,
      workspaceId,conversationId,fingerprint,(previous?.injection_count||0)+1,new Date().toISOString());
    this.run('DELETE FROM skill_recommendation_state WHERE workspace_id=? AND conversation_id NOT IN (SELECT conversation_id FROM skill_recommendation_state WHERE workspace_id=? ORDER BY updated_at DESC LIMIT 200)',workspaceId,workspaceId);
    return true;
  }
  recordSkillUsage({workspaceId,skillName,source='unknown',observationEvidence}={}) {
    if(typeof workspaceId!=='string'||!this.get('SELECT id FROM workspaces WHERE id=?',workspaceId))
      throw new Error('Skill usage requires a registered workspace');
    if(observationEvidence!=='host_observed_full_read')
      throw new Error('Skill usage requires explicit host-observed full-read evidence');
    const name=String(skillName||'').trim();
    if(!name||name.length>128||name.includes('\r')||name.includes('\n')||name.includes('\0'))
      throw new Error('Invalid Skill name');
    const allowedSources=new Set(['workspace','personal-workspace','workspace-manifest','workspace-plugin','personal-plugin','global','global-manifest','user-agents','cli-only','legacy-ide','plugin-cli','plugin','manifest','unknown']);
    if(!allowedSources.has(source))throw new Error('Invalid Skill source');
    const normalized=name.toLowerCase();
    const now=new Date().toISOString();
    this.run(`INSERT INTO skill_usage(workspace_id,skill_name,source,usage_count,last_used_at)
      VALUES(?,?,?,?,?)
      ON CONFLICT(workspace_id,skill_name) DO UPDATE SET
        source=excluded.source,
        usage_count=MIN(skill_usage.usage_count+1,1000000),
        last_used_at=excluded.last_used_at`,
      workspaceId,normalized,source,1,now);
    this.run('DELETE FROM skill_usage WHERE workspace_id=? AND skill_name NOT IN (SELECT skill_name FROM skill_usage WHERE workspace_id=? ORDER BY last_used_at DESC LIMIT 200)',workspaceId,workspaceId);
    return this.get('SELECT skill_name,source,usage_count,last_used_at FROM skill_usage WHERE workspace_id=? AND skill_name=?',workspaceId,normalized);
  }
  getSkillUsage(workspaceId) {
    if(typeof workspaceId!=='string'||!this.get('SELECT id FROM workspaces WHERE id=?',workspaceId))
      return {};
    const rows=this.all('SELECT skill_name,usage_count FROM skill_usage WHERE workspace_id=? ORDER BY last_used_at DESC LIMIT 200',workspaceId);
    return Object.fromEntries(rows.map(row=>[row.skill_name,Math.min(1000,row.usage_count)]));
  }
  recordTaskActivity({workspaceId,conversationId,kind,toolName,targetHash,outcome='completed',errorHash=null}={}) {
    if(!['file_read','file_write','terminal_command'].includes(kind))throw new Error('Invalid task activity kind');
    if(typeof conversationId!=='string'||! /^[A-Za-z0-9._:-]{4,128}$/.test(conversationId))return null;
    if(typeof targetHash!=='string'||! /^[a-f0-9]{64}$/.test(targetHash))return null;
    if(errorHash!==null&&(typeof errorHash!=='string'||! /^[a-f0-9]{64}$/.test(errorHash)))return null;
    if(!['completed','failed'].includes(outcome))return null;
    const linked=this.get('SELECT a.task_id FROM task_agents a JOIN tasks t ON t.id=a.task_id WHERE a.conversation_id=? AND t.workspace_id=? AND a.status=\'active\'',conversationId,workspaceId);
    if(!linked)return null;
    const checkpoint=this.get('SELECT COALESCE(MAX(sequence),0) AS sequence FROM task_checkpoints WHERE task_id=?',linked.task_id);
    this.run('INSERT INTO task_activity(task_id,workspace_id,conversation_id,checkpoint_sequence,kind,tool_name,target_hash,outcome,error_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      linked.task_id,workspaceId,conversationId,checkpoint.sequence,kind,String(toolName||'unknown').slice(0,80),targetHash,outcome,errorHash,new Date().toISOString());
    this.run('DELETE FROM task_activity WHERE task_id=? AND id NOT IN (SELECT id FROM task_activity WHERE task_id=? ORDER BY id DESC LIMIT 200)',linked.task_id,linked.task_id);
    return {task_id:linked.task_id};
  }
  recordTelemetry(wsId,{toolName,action,rawScopeTokens=0,responseTokens=0,scanStats=null}){
    const raw=Math.max(0,Math.round(rawScopeTokens));
    const resp=Math.max(0,Math.round(responseTokens));
    const saved=0; // Deprecated schema column: there is no observed native baseline.
    const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
    const ms=Number.isFinite(scanStats?.sync_duration_ms)&&scanStats.sync_duration_ms>=0?Math.min(600000,scanStats.sync_duration_ms):null;
    this.run('INSERT INTO telemetry(workspace_id,tool_name,action,raw_scope_tokens,response_tokens,tokens_saved,created_at,scan_duration_ms,scan_read_files,scan_reused_files,scan_read_bytes) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      wsId,String(toolName||'pilah'),String(action||''),raw,resp,saved,new Date().toISOString(),ms,count(scanStats?.read_files),count(scanStats?.reused_files),count(scanStats?.read_bytes));
    try {
      this.run('DELETE FROM telemetry WHERE workspace_id=? AND id NOT IN (SELECT id FROM telemetry WHERE workspace_id=? ORDER BY created_at DESC LIMIT 500)', wsId, wsId);
    } catch {}
  }
  getTelemetrySummary(wsId){
    const row=this.get('SELECT COUNT(*) AS calls, COALESCE(SUM(raw_scope_tokens),0) AS raw_scope_tokens, COALESCE(SUM(response_tokens),0) AS response_tokens, COALESCE(SUM(scan_read_files),0) AS scan_read_files, COALESCE(SUM(scan_reused_files),0) AS scan_reused_files, COALESCE(SUM(scan_read_bytes),0) AS scan_read_bytes, ROUND(AVG(scan_duration_ms),2) AS average_scan_duration_ms FROM telemetry WHERE workspace_id=?',wsId);
    return row||{calls:0,raw_scope_tokens:0,response_tokens:0};
  }
  recordSideQuestion({
    id=null,
    workspaceId=null,
    conversationId,
    parentConversationId=null,
    title=null,
    question,
    summary=null,
    status='resolved',
    transcriptPath=null,
    metadata={}
  }){
    if(!conversationId||!question)throw new Error('conversationId and question are required');
    const sanitizedTitle=title?String(title).slice(0,240):null;
    const sanitizedQuestion=String(question).slice(0,2000);
    const sanitizedSummary=summary?String(summary).slice(0,2000):null;
    const existing=this.get('SELECT * FROM side_questions WHERE conversation_id=? AND workspace_id IS ?',conversationId,workspaceId);
    const sid=id||existing?.id||sha256((workspaceId||'unassigned')+':'+conversationId+':'+(parentConversationId||'')).slice(0,32);
    // Explicit ids never grant ownership of a record in another workspace.
    const byId=this.get('SELECT workspace_id FROM side_questions WHERE id=?',sid);
    if(byId?.workspace_id!=null && byId.workspace_id!==workspaceId)
      throw new Error('Side question ID belongs to another workspace');
    const now=new Date().toISOString();
    const createdAt=existing?.created_at||now;
    const metaJson=JSON.stringify(metadata||{});
    this.run(
      `INSERT INTO side_questions(id,workspace_id,conversation_id,parent_conversation_id,title,question,summary,status,transcript_path,metadata_json,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET
         workspace_id=COALESCE(excluded.workspace_id,side_questions.workspace_id),
         parent_conversation_id=COALESCE(excluded.parent_conversation_id,side_questions.parent_conversation_id),
         title=COALESCE(excluded.title,side_questions.title),
         question=excluded.question,
         summary=COALESCE(excluded.summary,side_questions.summary),
         status=excluded.status,
         transcript_path=COALESCE(excluded.transcript_path,side_questions.transcript_path),
         metadata_json=excluded.metadata_json,
         updated_at=excluded.updated_at
       WHERE side_questions.workspace_id IS excluded.workspace_id OR side_questions.workspace_id IS NULL`,
      sid,workspaceId,conversationId,parentConversationId,sanitizedTitle,sanitizedQuestion,sanitizedSummary,status,transcriptPath,metaJson,createdAt,now
    );
    if(workspaceId){
      try{
        this.run('DELETE FROM side_questions WHERE workspace_id=? AND id NOT IN (SELECT id FROM side_questions WHERE workspace_id=? ORDER BY updated_at DESC LIMIT 100)', workspaceId, workspaceId);
      }catch{}
    }
    const saved=this.get('SELECT * FROM side_questions WHERE id=?',sid);
    if(!saved||(saved.workspace_id!=null&&saved.workspace_id!==workspaceId))
      throw new Error('Side question workspace ownership mismatch');
    return {...saved,metadata:JSON.parse(saved.metadata_json||'{}'),metadata_json:undefined};
  }
  listSideQuestions({workspaceId=null,parentConversationId=null,conversationId=null,limit=20}={}){
    let sql='SELECT * FROM side_questions WHERE 1=1';
    const params=[];
    if(workspaceId){sql+=' AND workspace_id=?';params.push(workspaceId);}
    if(parentConversationId){sql+=' AND parent_conversation_id=?';params.push(parentConversationId);}
    if(conversationId){sql+=' AND conversation_id=?';params.push(conversationId);}
    sql+=' ORDER BY updated_at DESC LIMIT ?';
    params.push(Math.max(1,Math.min(100,Number(limit)||20)));
    return this.all(sql,...params).map(r=>({...r,metadata:JSON.parse(r.metadata_json||'{}'),metadata_json:undefined}));
  }
  getSideQuestion(idOrConvId,{workspaceId=null}={}){
    if(!workspaceId)return null;
    const row=this.get('SELECT * FROM side_questions WHERE workspace_id=? AND (id=? OR conversation_id=?) LIMIT 1',workspaceId,idOrConvId,idOrConvId);
    if(!row)return null;
    return {...row,metadata:JSON.parse(row.metadata_json||'{}'),metadata_json:undefined};
  }
  snapshotArtifact({workspaceId=null,conversationId,artifactPath,content=null,workspaceRoot=null}){
    if(!conversationId||typeof conversationId!=='string'||!/^[a-zA-Z0-9_\-.]{4,64}$/.test(conversationId)){
      throw new Error('Valid conversationId is required for artifact snapshot');
    }
    // A workspace-bound snapshot must not be rebound to another workspace ID.
    if(workspaceRoot && workspaceId && this.register(workspaceRoot)!==workspaceId){
      throw new Error('Artifact workspace identity mismatch');
    }
    const validPath=safeArtifactPath(workspaceRoot,conversationId,artifactPath,{mustExist:content===null});
    const artifactName=path.basename(validPath);
    let rawContent=content;
    if(rawContent===null){
      const read=readSafeBytesFile(validPath,{maxBytes:MAX_ARTIFACT_BYTES});
      if(!read.ok)throw new Error('Artifact file is unsafe or too large');
      rawContent=read.bytes.toString('utf8');
    }
    if(typeof rawContent!=='string'||Buffer.byteLength(rawContent)>MAX_ARTIFACT_BYTES){
      throw new Error(`Artifact content exceeds maximum allowed size (${MAX_ARTIFACT_BYTES/1024} KB)`);
    }
    const contentSha=sha256(rawContent);
    // Serialize version allocation and retention across concurrent processes.
    // The database is the source of truth; filesystem shadows are best-effort.
    let outcome,removedVersions=[];
    this.transaction(()=>{
      const latest=this.get(
        'SELECT * FROM artifact_versions WHERE workspace_id IS ? AND conversation_id=? AND artifact_name=? ORDER BY version_number DESC LIMIT 1',
        workspaceId||null,conversationId,artifactName
      );
      if(latest&&latest.content_sha===contentSha){
        outcome={...latest,changed:false};
        return;
      }
      const versionNumber=latest?latest.version_number+1:1;
      const diff=latest?computeUnifiedDiff(latest.content,rawContent,'v'+latest.version_number,'v'+versionNumber):'';
      const id=sha256((workspaceId||'unassigned')+':'+conversationId+':'+artifactName+':'+versionNumber+':'+contentSha).slice(0,32);
      const now=new Date().toISOString();
      this.run(
        'INSERT INTO artifact_versions(id,workspace_id,conversation_id,artifact_name,version_number,content_sha,content,diff_from_previous,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
        id,workspaceId||null,conversationId,artifactName,versionNumber,contentSha,rawContent,diff,now
      );
      // Keep retention independent of filesystem-shadow write success.
      const excess=this.all(
        'SELECT id,version_number FROM artifact_versions WHERE workspace_id IS ? AND conversation_id=? AND artifact_name=? ORDER BY version_number DESC LIMIT -1 OFFSET 10',
        workspaceId||null,conversationId,artifactName
      );
      for(const oldRow of excess)this.run('DELETE FROM artifact_versions WHERE id=?',oldRow.id);
      removedVersions=excess.map(x=>x.version_number);
      outcome={
        id,workspace_id:workspaceId||null,conversation_id:conversationId,artifact_name:artifactName,
        version_number:versionNumber,content_sha:contentSha,diff_from_previous:diff,created_at:now,
        changed:true,bytes:Buffer.byteLength(rawContent)
      };
    });
    if(!outcome.changed)return outcome;
    try{
      const histDir=path.join(this.base,'artifact_history',workspaceId||'unassigned',conversationId);
      // Create one component at a time; recursive mkdir would follow a
      // pre-existing malicious symlink before we could inspect it.
      let cursor=this.base;
      for(const part of path.relative(this.base,histDir).split(path.sep)){
        cursor=path.join(cursor,part);
        try{fs.mkdirSync(cursor,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
        const stat=fs.lstatSync(cursor);
        if(stat.isSymbolicLink()||!stat.isDirectory())throw Error('Unsafe artifact shadow path');
      }
      try{fs.chmodSync(histDir,0o700)}catch{}
      const shadowPath=path.join(histDir,artifactName+'.v'+outcome.version_number+'.md');
      try{fs.writeFileSync(shadowPath,rawContent,{encoding:'utf8',mode:0o600,flag:'wx'})}catch{}
      for(const n of removedVersions){
        const oldShadow=path.join(histDir,artifactName+'.v'+n+'.md');
        try{fs.unlinkSync(oldShadow)}catch{}
      }
    }catch{}
    return outcome;
  }
  listArtifactVersions({workspaceId=null,conversationId,artifactName=null,limit=50}={}){
    let sql="SELECT id,workspace_id,conversation_id,artifact_name,version_number,content_sha,created_at,LENGTH(content) AS bytes,(diff_from_previous IS NOT NULL AND diff_from_previous!='') AS has_diff FROM artifact_versions WHERE 1=1";
    const params=[];
    if(conversationId){sql+=' AND conversation_id=?';params.push(conversationId);}
    if(workspaceId){sql+=' AND workspace_id=?';params.push(workspaceId);}
    if(artifactName){sql+=' AND artifact_name=?';params.push(artifactName);}
    sql+=' ORDER BY version_number DESC LIMIT ?';
    params.push(Math.max(1,Math.min(200,Number(limit)||50)));
    return this.all(sql,...params);
  }
  getArtifactVersion({workspaceId=null,conversationId,artifactName,versionNumber=null}={}){
    let sql='SELECT * FROM artifact_versions WHERE conversation_id=? AND artifact_name=?';
    const params=[conversationId,artifactName];
    if(workspaceId){sql+=' AND workspace_id=?';params.push(workspaceId);}
    if(versionNumber!==null&&versionNumber!==undefined){
      sql+=' AND version_number=?';
      params.push(Number(versionNumber));
    }else{
      sql+=' ORDER BY version_number DESC LIMIT 1';
    }
    return this.get(sql,...params)||null;
  }
  getArtifactDiff({workspaceId=null,conversationId,artifactName,v1=null,v2=null}={}){
    if(!v1&&!v2){
      let sql='SELECT * FROM artifact_versions WHERE conversation_id=? AND artifact_name=?';
      const params=[conversationId,artifactName];
      if(workspaceId){sql+=' AND workspace_id=?';params.push(workspaceId);}
      sql+=' ORDER BY version_number DESC LIMIT 1';
      const latest=this.get(sql,...params);
      if(!latest)return null;
      return {
        artifact_name:artifactName,
        v1:latest.version_number>1?latest.version_number-1:0,
        v2:latest.version_number,
        diff:latest.diff_from_previous||''
      };
    }
    const row1=v1?this.getArtifactVersion({workspaceId,conversationId,artifactName,versionNumber:v1}):null;
    const row2=v2?this.getArtifactVersion({workspaceId,conversationId,artifactName,versionNumber:v2}):null;
    // A nonexistent explicitly requested version is not an empty artifact:
    // returning a diff against empty content could falsely imply a real history.
    const missing_versions=[...(v1&&!row1?[v1]:[]),...(v2&&!row2?[v2]:[])];
    if(missing_versions.length)return {artifact_name:artifactName,v1:v1||0,v2:v2||0,status:'version_not_found',missing_versions,diff:null};
    const content1=row1?.content||'';
    const content2=row2?.content||'';
    return {
      artifact_name:artifactName,
      v1:v1||0,
      v2:v2||0,
      diff:computeUnifiedDiff(content1,content2,`v${v1||0}`,`v${v2||0}`)
    };
  }
  scanAndSnapshotBrainArtifacts(conversationId,brainDir=null,{workspaceId=null,workspaceRoot=null}={}){
    if(!conversationId)return [];
    const bDir=brainDir||path.join(getHomeDir(),'.gemini','antigravity','brain',conversationId);
    if(!fs.existsSync(bDir))return [];
    const results=[];
    try{
      const files=fs.readdirSync(bDir,{withFileTypes:true});
      for(const entry of files){
        if(entry.isFile()&&entry.name.endsWith('.md')){
          const filePath=path.join(bDir,entry.name);
          const snap=this.snapshotArtifact({workspaceId,workspaceRoot,conversationId,artifactPath:filePath});
          if(snap&&snap.changed)results.push(snap);
        }
      }
    }catch{}
    return results;
  }
}

export function computeUnifiedDiff(oldStr,newStr,oldLabel='vPrevious',newLabel='vCurrent'){
  if(oldStr===newStr)return '';
  const oldLines=oldStr?oldStr.split('\n'):[];
  const newLines=newStr?newStr.split('\n'):[];
  const diff=[`--- ${oldLabel}`,`+++ ${newLabel}`];
  const m=oldLines.length,n=newLines.length;
  if(m>2500||n>2500){
    diff.push(`@@ -1,${m} +1,${n} @@`,`- (previous content: ${m} lines)`,`+ (updated content: ${n} lines)`);
    return diff.join('\n');
  }
  const dp=Array.from({length:m+1},()=>new Uint16Array(n+1));
  for(let i=0;i<m;i++){
    for(let j=0;j<n;j++){
      dp[i+1][j+1]=oldLines[i]===newLines[j]?dp[i][j]+1:Math.max(dp[i+1][j],dp[i][j+1]);
    }
  }
  let i=m,j=n;
  const script=[];
  while(i>0||j>0){
    if(i>0&&j>0&&oldLines[i-1]===newLines[j-1]){
      script.push({type:' ',text:oldLines[i-1]});
      i--;j--;
    }else if(j>0&&(i===0||dp[i][j-1]>=dp[i-1][j])){
      script.push({type:'+',text:newLines[j-1]});
      j--;
    }else if(i>0&&(j===0||dp[i][j-1]<dp[i-1][j])){
      script.push({type:'-',text:oldLines[i-1]});
      i--;
    }
  }
  script.reverse();
  let hunk=[],inHunk=false;
  for(let idx=0;idx<script.length;idx++){
    const item=script[idx];
    if(item.type!==' '){
      if(!inHunk){
        inHunk=true;
        const start=Math.max(0,idx-2);
        for(let k=start;k<idx;k++){
          if(script[k].type===' ')hunk.push(' '+script[k].text);
        }
      }
      hunk.push(item.type+item.text);
    }else if(inHunk){
      hunk.push(' '+item.text);
      const nextChange=script.slice(idx+1,idx+3).some(x=>x.type!==' ');
      if(!nextChange){
        diff.push(...hunk);
        hunk=[];
        inHunk=false;
      }
    }
  }
  if(hunk.length>0)diff.push(...hunk);
  return diff.join('\n');
}
export const uniqueId=(prefix)=>`${prefix}-${cryptoRandom()}`;
function cryptoRandom(){return globalThis.crypto.randomUUID()}
