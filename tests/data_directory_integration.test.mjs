import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {Database} from '../src/sqlite-compat.mjs';
import {Store} from '../src/storage.mjs';
import {dataDir} from '../src/security.mjs';

function withEnvironment(values,fn){
  const keys=Object.keys(values);
  const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  for(const [key,value] of Object.entries(values)){
    if(value===null)delete process.env[key];
    else process.env[key]=value;
  }
  try{return fn()}finally{
    for(const key of keys){
      if(previous[key]===undefined)delete process.env[key];
      else process.env[key]=previous[key];
    }
  }
}

test('lifecycle hooks and MCP use the same canonical store when only MCP receives PLUGIN_DATA',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-shared-store-'));
  const home=path.join(root,'home');
  const pluginData=path.join(root,'plugin-data');
  const workspace=path.join(root,'workspace');
  fs.mkdirSync(home,{recursive:true});
  fs.mkdirSync(pluginData,{recursive:true});
  fs.mkdirSync(workspace,{recursive:true});
  const canonical=path.join(home,'.config','pilah','data');
  try{
    withEnvironment({HOME:home,USERPROFILE:home,PILAH_DATA_DIR:null,PLUGIN_DATA:pluginData},()=>{
      assert.equal(dataDir(),canonical);
      const mcpStore=new Store();
      try{
        assert.equal(mcpStore.base,canonical);
        mcpStore.register(workspace);
      }finally{mcpStore.close()}
    });

    const hookEnv={...process.env,HOME:home,USERPROFILE:home};
    delete hookEnv.PILAH_DATA_DIR;
    delete hookEnv.PLUGIN_DATA;
    const hook=spawnSync(process.execPath,['scripts/hook.mjs'],{
      cwd:process.cwd(),
      env:hookEnv,
      input:JSON.stringify({hookEventName:'SessionStart',conversationId:'shared-store-session-1234',
        workspacePaths:[workspace],cwd:workspace}),
      encoding:'utf8',timeout:5000
    });
    assert.equal(hook.status,0,hook.stderr);
    const hookOut=JSON.parse(hook.stdout);
    assert.deepEqual(hookOut,{},'Fresh installs default to on-demand (no automatic SessionStart policy injection)');
    assert.ok(fs.existsSync(path.join(canonical,'active-session.json')));

    const pluginEnv={...process.env,HOME:home,USERPROFILE:home,PLUGIN_DATA:pluginData};
    delete pluginEnv.PILAH_DATA_DIR;
    const hookWithPluginEnv=spawnSync(process.execPath,['--input-type=module','-e',
      "import {dataDir} from './src/security.mjs'; process.stdout.write(dataDir())"],{
      cwd:process.cwd(),
      env:pluginEnv,
      encoding:'utf8',timeout:5000
    });
    assert.equal(hookWithPluginEnv.status,0,hookWithPluginEnv.stderr);
    assert.equal(hookWithPluginEnv.stdout,canonical);
  }finally{fs.rmSync(root,{recursive:true,force:true})}
});

test('previous PLUGIN_DATA database is preserved and migrated into the canonical shared store',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-plugin-data-migration-'));
  const home=path.join(root,'home');
  const pluginData=path.join(root,'plugin-data');
  fs.mkdirSync(home,{recursive:true});
  fs.mkdirSync(pluginData,{recursive:true});
  const legacyFile=path.join(pluginData,'pilah.sqlite');
  const canonical=path.join(home,'.config','pilah','data');
  const legacy=new Database(legacyFile);
  try{
    legacy.exec('CREATE TABLE migration_probe (id TEXT PRIMARY KEY, value TEXT NOT NULL)');
    legacy.prepare('INSERT INTO migration_probe(id,value) VALUES(?,?)').run('kept','legacy-plugin-row');
  }finally{legacy.close()}
  try{
    withEnvironment({HOME:home,USERPROFILE:home,PILAH_DATA_DIR:null,PLUGIN_DATA:pluginData},()=>{
      assert.equal(dataDir(),canonical);
      // Hooks pass their resolved base explicitly; this must still perform
      // canonical-store migration before creating the new database.
      const hookStore=new Store(canonical);
      try{
        assert.equal(hookStore.get("SELECT value FROM migration_probe WHERE id='kept'").value,'legacy-plugin-row');
      }finally{hookStore.close()}
      const mcpStore=new Store();
      try{
        assert.equal(mcpStore.get("SELECT value FROM migration_probe WHERE id='kept'").value,'legacy-plugin-row');
      }finally{mcpStore.close()}
    });
    assert.ok(fs.existsSync(legacyFile),'legacy source database must remain untouched');
    assert.ok(fs.existsSync(path.join(canonical,'pilah.sqlite')));
  }finally{fs.rmSync(root,{recursive:true,force:true})}
});
