import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

test('reset utility previews first, backs up PILAH state, and preserves plugin install and projects',()=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-reset-test-'));
  const pilahConfig=path.join(home,'.config','pilah');
  const customData=path.join(home,'CustomState','data');
  const pluginData=path.join(home,'.gemini','antigravity','plugin_data','pilah');
  const pluginInstall=path.join(home,'.gemini','config','plugins','pilah');
  const workspace=path.join(home,'Projects','keep-me');
  fs.mkdirSync(path.join(pilahConfig,'data'),{recursive:true});
  fs.mkdirSync(customData,{recursive:true});
  fs.mkdirSync(pluginData,{recursive:true});
  fs.mkdirSync(pluginInstall,{recursive:true});
  fs.mkdirSync(workspace,{recursive:true});
  fs.writeFileSync(path.join(pilahConfig,'data','pilah.sqlite'),'pilah-db');
  fs.writeFileSync(path.join(pilahConfig,'settings.json'),'{}');
  const legacyA2a=path.join(home,'.config','a2a');
  const legacyVerifykit=path.join(home,'.config','verifykit');
  fs.mkdirSync(legacyA2a,{recursive:true});
  fs.mkdirSync(legacyVerifykit,{recursive:true});
  fs.writeFileSync(path.join(legacyA2a,'settings.json'),'{"mode":"always-on"}');
  fs.writeFileSync(path.join(legacyA2a,'allowed-workspaces.json'),'{"allowed":[]}');
  fs.writeFileSync(path.join(legacyVerifykit,'settings.json'),'{"compact":false}');
  fs.writeFileSync(path.join(legacyVerifykit,'allowed-workspaces.json'),'{"allowed":[]}');
  fs.writeFileSync(path.join(customData,'pilah.sqlite'),'custom-db');
  fs.writeFileSync(path.join(pluginData,'pilah.sqlite'),'plugin-db');
  fs.writeFileSync(path.join(pluginInstall,'plugin.json'),'{"name":"pilah"}');
  fs.writeFileSync(path.join(workspace,'important.txt'),'keep');
  const canonicalize=value=>process.platform==='darwin'?fs.realpathSync.native(value):path.resolve(value);
  const canonicalPilahConfig=canonicalize(pilahConfig);
  const canonicalCustomData=canonicalize(customData);
  const canonicalPluginData=canonicalize(pluginData);

  const env={...process.env,HOME:home,USERPROFILE:home};
  delete env.PLUGIN_DATA;
  for(const key of Object.keys(env))if(key.endsWith('_DATA_DIR')&&key!=='PILAH_DATA_DIR')delete env[key];
  env.PILAH_DATA_DIR=customData;
  const run=args=>spawnSync(process.execPath,['scripts/reset-local.mjs',...args],{
    cwd:process.cwd(),env,encoding:'utf8',timeout:10000
  });

  try{
    const preview=run([]);
    assert.equal(preview.status,0,preview.stderr);
    const previewJson=JSON.parse(preview.stdout);
    assert.equal(previewJson.status,'dry_run');
    assert.ok(previewJson.targets.some(x=>x.path===canonicalPilahConfig),preview.stdout);
    assert.ok(previewJson.targets.some(x=>x.path===canonicalCustomData));
    assert.ok(previewJson.targets.some(x=>x.path===canonicalPluginData));
    for(const legacyFile of [
      path.join(legacyA2a,'settings.json'),
      path.join(legacyA2a,'allowed-workspaces.json'),
      path.join(legacyVerifykit,'settings.json'),
      path.join(legacyVerifykit,'allowed-workspaces.json'),
    ])assert.ok(previewJson.targets.some(x=>x.path===canonicalize(legacyFile)),preview.stdout);
    assert.ok(fs.existsSync(path.join(pilahConfig,'data','pilah.sqlite')));
    assert.ok(fs.existsSync(path.join(pluginData,'pilah.sqlite')));

    const confirmed=run(['--confirm-reset']);
    assert.equal(confirmed.status,0,confirmed.stderr);
    const result=JSON.parse(confirmed.stdout);
    assert.equal(result.status,'completed');
    assert.ok(!fs.existsSync(pilahConfig));
    assert.ok(!fs.existsSync(customData));
    assert.ok(!fs.existsSync(pluginData));
    for(const legacyFile of [
      path.join(legacyA2a,'settings.json'),
      path.join(legacyA2a,'allowed-workspaces.json'),
      path.join(legacyVerifykit,'settings.json'),
      path.join(legacyVerifykit,'allowed-workspaces.json'),
    ])assert.ok(!fs.existsSync(legacyFile));
    assert.equal(fs.readFileSync(path.join(pluginInstall,'plugin.json'),'utf8'),'{"name":"pilah"}');
    assert.equal(fs.readFileSync(path.join(workspace,'important.txt'),'utf8'),'keep');
    assert.ok(fs.existsSync(result.backup_directory));
    assert.ok(fs.readdirSync(result.backup_directory).length>=3);
  }finally{fs.rmSync(home,{recursive:true,force:true})}
});
