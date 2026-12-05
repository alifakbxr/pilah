import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import * as sqlite from 'node:sqlite';
import {Database,sqliteApiName} from '../src/sqlite-compat.mjs';
import {Store} from '../src/storage.mjs';
import {dataDir} from '../src/security.mjs';

function withTemp(fn){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-node-runtime-'));
  try{return fn(root)}
  finally{fs.rmSync(root,{recursive:true,force:true})}
}

test('Node 22-26 SQLite compatibility chooses current Database when available',()=>{
  assert.equal(typeof Database,'function');
  assert.equal(Database,typeof sqlite.Database==='function'?sqlite.Database:sqlite.DatabaseSync);
  assert.equal(sqliteApiName,typeof sqlite.Database==='function'?'Database':'DatabaseSync');
  const db=new Database(':memory:');
  try{
    db.exec('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; CREATE TABLE test (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    db.prepare('INSERT INTO test(value) VALUES(?)').run('runtime-ok');
    assert.equal(db.prepare('SELECT value FROM test WHERE id=1').get().value,'runtime-ok');
    assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
  }finally{db.close()}
});

test('SQLite synchronous store creates persistent WAL data and commits/rolls back',()=>withTemp(root=>{
  const data=path.join(root,'pilah-private-store');
  let store=new Store(data);
  try{
    assert.equal(store.get("SELECT value FROM meta WHERE key='schema_version'").value,'2');
    assert.equal(store.get('PRAGMA journal_mode').journal_mode,'wal');
    store.run("INSERT INTO meta(key,value) VALUES('node-runtime','cross-version')");
    assert.throws(()=>store.transaction(()=>{
      store.run("INSERT INTO meta(key,value) VALUES('rolled-back','should-not-remain')");
      throw Error('abort transaction');
    }),/abort transaction/);
    assert.equal(store.get("SELECT value FROM meta WHERE key='rolled-back'"),undefined);
  }finally{store.close()}
  store=new Store(data);
  try{
    assert.equal(store.get("SELECT value FROM meta WHERE key='node-runtime'").value,'cross-version');
    assert.equal(store.get('PRAGMA trusted_schema').trusted_schema,0);
  }finally{store.close()}
}));

test('Legacy A2A database migrates into the canonical PILAH database with VACUUM INTO',()=>withTemp(root=>{
  const data=path.join(root,'private-migration');
  fs.mkdirSync(data,{recursive:true,mode:0o700});
  const legacyFile=path.join(data,'a2a.sqlite');
  const oldDb=new Database(legacyFile);
  try{
    oldDb.exec("CREATE TABLE migration_probe (id TEXT PRIMARY KEY, value TEXT NOT NULL)");
    oldDb.prepare('INSERT INTO migration_probe(id,value) VALUES(?,?)').run('retained','legacy-row');
  }finally{oldDb.close()}
  const store=new Store(data);
  try{
    assert.equal(store.get("SELECT value FROM migration_probe WHERE id='retained'").value,'legacy-row');
    assert.equal(store.get("SELECT value FROM meta WHERE key='schema_version'").value,'2');
    assert.ok(fs.existsSync(path.join(data,'pilah.sqlite')));
  }finally{store.close()}
  assert.ok(fs.existsSync(legacyFile),'Original legacy DB must not be deleted');
}));

test('custom Store paths do not import global legacy databases',()=>withTemp(root=>{
  const home=path.join(root,'home');
  const legacy=path.join(home,'.config','a2a','data');
  const custom=path.join(root,'isolated-store');
  fs.mkdirSync(legacy,{recursive:true,mode:0o700});
  const legacyFile=path.join(legacy,'a2a.sqlite');
  const oldDb=new Database(legacyFile);
  try{
    oldDb.exec('CREATE TABLE migration_probe (id TEXT PRIMARY KEY, value TEXT NOT NULL)');
    oldDb.prepare('INSERT INTO migration_probe(id,value) VALUES(?,?)').run('must-not-leak','legacy-row');
  }finally{oldDb.close()}

  const keys=['HOME','USERPROFILE','PILAH_DATA_DIR','PLUGIN_DATA','A2A_DATA_DIR','VERIFYKIT_DATA_DIR'];
  const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  try{
    process.env.HOME=home;process.env.USERPROFILE=home;
    delete process.env.PILAH_DATA_DIR;delete process.env.PLUGIN_DATA;
    delete process.env.A2A_DATA_DIR;delete process.env.VERIFYKIT_DATA_DIR;

    const store=new Store(custom);
    try{
      assert.equal(store.get("SELECT name FROM sqlite_master WHERE type='table' AND name='migration_probe'"),undefined);
      assert.equal(store.get("SELECT COUNT(*) AS n FROM telemetry").n,0);
    }finally{store.close()}
    assert.ok(fs.existsSync(legacyFile),'Global legacy source must remain untouched');
  }finally{
    for(const key of keys)if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];
  }
}));

test('custom legacy data override is migration-only and never becomes the new PILAH path',()=>{
 withTemp(root=>{
  const home=path.join(root,'home'),legacy=path.join(root,'legacy-store');
  fs.mkdirSync(home);fs.mkdirSync(legacy,{recursive:true,mode:0o700});
  const legacyFile=path.join(legacy,'a2a.sqlite');
  const oldDb=new Database(legacyFile);
  try{
   oldDb.exec('CREATE TABLE migration_probe (id TEXT PRIMARY KEY, value TEXT NOT NULL)');
   oldDb.prepare('INSERT INTO migration_probe(id,value) VALUES(?,?)').run('custom','preserved');
  }finally{oldDb.close()}
  const keys=['HOME','USERPROFILE','PILAH_DATA_DIR','PLUGIN_DATA','A2A_DATA_DIR','VERIFYKIT_DATA_DIR'];
  const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  try{
   process.env.HOME=home;process.env.USERPROFILE=home;
   process.env.A2A_DATA_DIR=legacy;
   delete process.env.PILAH_DATA_DIR;delete process.env.PLUGIN_DATA;delete process.env.VERIFYKIT_DATA_DIR;
   const target=path.join(home,'.config','pilah','data');
   assert.equal(dataDir(),target);
   const store=new Store();
   try{
    assert.equal(store.file,path.join(target,'pilah.sqlite'));
    assert.equal(store.get("SELECT value FROM migration_probe WHERE id='custom'").value,'preserved');
   }finally{store.close()}
   assert.ok(fs.existsSync(legacyFile),'Legacy source remains untouched');
  }finally{
   for(const key of keys)if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];
  }
 });
});

test('retired host plugin data directory is a migration source, never the new write target',()=>{
 withTemp(root=>{
  const home=path.join(root,'home'),oldPluginData=path.join(home,'.gemini','antigravity','plugin_data','a2a');
  fs.mkdirSync(oldPluginData,{recursive:true,mode:0o700});
  const legacyFile=path.join(oldPluginData,'a2a.sqlite');
  const oldDb=new Database(legacyFile);
  try{
   oldDb.exec('CREATE TABLE migration_probe (id TEXT PRIMARY KEY, value TEXT NOT NULL)');
   oldDb.prepare('INSERT INTO migration_probe(id,value) VALUES(?,?)').run('host','preserved');
  }finally{oldDb.close()}
  const keys=['HOME','USERPROFILE','PILAH_DATA_DIR','PLUGIN_DATA','A2A_DATA_DIR','VERIFYKIT_DATA_DIR'];
  const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  try{
   process.env.HOME=home;process.env.USERPROFILE=home;
   process.env.PLUGIN_DATA=oldPluginData;
   delete process.env.PILAH_DATA_DIR;delete process.env.A2A_DATA_DIR;delete process.env.VERIFYKIT_DATA_DIR;
   const target=path.join(home,'.config','pilah','data');
   assert.equal(dataDir(),target);
   const store=new Store();
   try{
    assert.equal(store.file,path.join(target,'pilah.sqlite'));
    assert.equal(store.get("SELECT value FROM migration_probe WHERE id='host'").value,'preserved');
   }finally{store.close()}
   assert.ok(fs.existsSync(legacyFile));
  }finally{
   for(const key of keys)if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];
  }
 });
});

test('CLI doctor reports running Node version on all supported runtimes',()=>withTemp(root=>{
  const data=path.join(root,'doctor-store');
  const subprocess=spawnSync(process.execPath,['scripts/pilah.mjs','doctor'],{
    cwd:fileURLToPath(new URL('../',import.meta.url)),
    env:{...process.env,PILAH_DATA_DIR:data},
    timeout:15000,encoding:'utf8',windowsHide:true
  });
  assert.equal(subprocess.status,0,subprocess.stderr);
  const doctor=JSON.parse(subprocess.stdout);
  assert.equal(doctor.node,process.versions.node);
  assert.equal(doctor.node_requirement,'>=22.13.0');
  assert.equal(doctor.sqlite,'node:sqlite');
  assert.equal(doctor.sqlite_api,sqliteApiName);
  assert.equal(doctor.sqlite_version,process.versions.sqlite||null);
  assert.equal(doctor.node_binary,process.execPath);
}));
