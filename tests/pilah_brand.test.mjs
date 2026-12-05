import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {TOOLS,getListedTools,validateArgs} from '../src/tools.mjs';
import {ALWAYS_ON_POLICY} from '../scripts/hook.mjs';

const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('PILAH is the only default public skill and MCP identity',()=>{
 const plugin=JSON.parse(read('plugin.json'));
 const pkg=JSON.parse(read('package.json'));
 const mcp=JSON.parse(read('mcp_config.json'));
 assert.equal(plugin.name,'pilah');
 assert.equal(plugin.displayName,'PILAH');
 assert.equal(pkg.name,'@aliip/pilah');
 assert.equal(pkg.version,plugin.version);
 assert.equal(pkg.bin.pilah,'scripts/pilah.mjs');
 assert.deepEqual(Object.keys(pkg.bin),['pilah']);
 assert.equal(fs.existsSync(new URL('../scripts/a2a.mjs',import.meta.url)),false);
 assert.equal(fs.existsSync(new URL('../scripts/verifykit.mjs',import.meta.url)),false);
 assert.equal(Object.keys(mcp.mcpServers).join(','),'pilah');
 assert.equal(mcp.mcpServers.pilah.tools,undefined);
 assert.equal(mcp.mcpServers.pilah.env.PILAH_MCP_SCHEMA_PROFILE,'minimal');
 assert.deepEqual(TOOLS.map(x=>x.name),['pilah_context','pilah_impact','pilah_verify','pilah_evidence']);
 assert.deepEqual(getListedTools().map(x=>x.name),TOOLS.map(x=>x.name));
 assert.equal(TOOLS.length,4);
 assert.equal(fs.existsSync(new URL('../skills/a2a/SKILL.md',import.meta.url)),false,'do not load duplicate legacy skill metadata');
 const skill=read('skills/pilah/SKILL.md');
 assert.match(skill,/0 calls/);
 assert.match(skill,/existing project code/);
 assert.match(skill,/pilah_verify/);
 assert.ok(skill.length<3000);
 assert.ok(ALWAYS_ON_POLICY.length<=350);
});

test('only PILAH tool names are callable and validated',()=>{
 for(const op of ['context','impact','verify','evidence']){
  const params={workspace:'/tmp',...(op==='verify'?{operation:'plan'}:op==='evidence'?{operation:'list'}:{})};
  assert.doesNotThrow(()=>validateArgs('pilah_'+op,params));
  for(const retired of ['a2a_'+op,'verifykit_'+op])assert.throws(()=>validateArgs(retired,params),/Unknown tool/);
 }
 assert.equal(TOOLS.length,4);
 assert.deepEqual(getListedTools().map(x=>x.name),['pilah_context','pilah_impact','pilah_verify','pilah_evidence']);
});

test('PILAH package leaves existing data identities in place instead of overwriting them',()=>{
 const pkg=JSON.parse(read('package.json'));
 assert.equal(pkg.dependencies,undefined);
 const contract=read('docs/ENGINEERING_METHOD.md');
 assert.match(contract,/environment settings and local databases/);
 assert.match(contract,/unverified|unproven|pending/i);
 assert.match(read('README.md'),/PILAH/);
});
