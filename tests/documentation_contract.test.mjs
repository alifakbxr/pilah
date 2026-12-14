import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {TOOLS} from '../src/tools.mjs';

const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
const read=relative=>fs.readFileSync(path.join(root,relative),'utf8');
const files=['README.md','CONTRIBUTING.md','CHANGELOG.md','skills/pilah/SKILL.md','rules/AGENTS.md',
  ...fs.readdirSync(path.join(root,'docs')).filter(n=>n.endsWith('.md')).map(n=>'docs/'+n)];
const content=Object.fromEntries(files.map(file=>[file,read(file)]));
const pkg=JSON.parse(read('package.json')),plugin=JSON.parse(read('plugin.json'));
const index=content['docs/README.md'];
const architecture=content['docs/architecture.md'];
const configuration=content['docs/configuration.md'];
const readme=content['README.md'];

test('documentation covers every Markdown page from docs/README.md',()=>{
 assert.ok(index.includes('PILAH'));
 for(const file of files.filter(f=>f.startsWith('docs/')&&f!=='docs/README.md')){
   assert.ok(index.includes(file.slice(5)),'Undocumented page: '+file);
 }
 assert.equal(new Set(files).size,files.length);
});

test('public Markdown is PILAH-only without legacy or unrelated project names',()=>{
 for(const [file,body] of Object.entries(content)){
   assert.doesNotMatch(body,/\b(a2a|verifykit|stockroom)\b/i,file+': retired or unrelated project name must not appear in docs');
 }
 assert.equal(pkg.bin.pilah,'scripts/pilah.mjs');
 assert.ok(fs.existsSync(path.join(root,'scripts/pilah.mjs')));
});

test('all local Markdown links resolve and no machine-local file URLs leak into public docs',()=>{
 for(const [file,text] of Object.entries(content)){
   assert.doesNotMatch(text,/file:\/\/\/home\/|file:\/\/\/Users\/|file:\/\/\/[A-Za-z]:/i,file);
   for(const match of text.matchAll(/\[[^\]\n]+\]\(([^)\n]+)\)/g)){
     const href=match[1].trim().split(/\s+"/)[0];
     if(!href || /^(?:https?:\/\/|mailto:|#|data:|plugin:)/i.test(href))continue;
     if(href.startsWith('<')&&href.endsWith('>'))continue;
     const target=decodeURIComponent(href.split('#')[0].split('?')[0]);
     if(!target)continue;
     const resolved=path.resolve(root,path.dirname(file),target);
     assert.ok(resolved===root||resolved.startsWith(root+path.sep),file+': link escapes repo: '+href);
     assert.ok(fs.existsSync(resolved),file+': link target missing: '+href);
   }
 }
});

test('README, architecture, configuration, skill, plugin and CLI agree on version, four tools and runtime',()=>{
 assert.equal(pkg.version,plugin.version);
 assert.equal(TOOLS.length,4);
 assert.equal(pkg.engines.node,'>=22.13.0');
 for(const name of TOOLS.map(x=>x.name)){
   for(const file of ['README.md','docs/architecture.md','skills/pilah/SKILL.md']){
     assert.ok(content[file].includes(name),file+': missing '+name);
   }
 }
 const help=spawnSync(process.execPath,['scripts/pilah.mjs','help'],{cwd:root,encoding:'utf8',timeout:15000});
 assert.equal(help.status,0,help.stderr);
 const combinedCliDocs=readme+'\n'+configuration;
 for(const command of ['doctor','mode','toggle','compact','autotrust','allow','revoke','tokens','inspect','impact','status','hooks','filter']){
   assert.match(help.stdout,new RegExp('\\b'+command+'\\b'));
   assert.ok(combinedCliDocs.includes('pilah '+command),'CLI docs missing: pilah '+command);
 }
 assert.match(readme,/PILAH/);
});

test('architecture doc documents hook lifecycle and evidence boundaries',()=>{
 const hooks=JSON.parse(read('hooks.json'));
 const types=new Set(Object.values(hooks).flatMap(group=>Object.keys(group)));
 assert.ok(types.has('SessionStart'));
 assert.ok(types.has('PostToolUse'));
 assert.ok(types.has('PreInvocation'));
 assert.ok(/unverified|local proof|evidence/i.test(architecture),'architecture.md: acceptance boundary missing');
 assert.ok(!content['skills/pilah/SKILL.md'].includes('not fixed by this workflow'));
});
