import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {getListedTools} from '../src/tools.mjs';
import {ALWAYS_ON_POLICY} from '../scripts/hook.mjs';

const read = name => fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');

test('PILAH exposes four lazily registered model-discoverable tools',()=>{
 const config=JSON.parse(read('mcp_config.json'));
 const server=config.mcpServers.pilah;
 assert.equal(server.command,'node');
 assert.ok(server.args.some(arg=>arg.includes('/src/mcp.mjs')));
 const listed=getListedTools();
 assert.deepEqual(listed.map(x=>x.name).sort(),['pilah_context','pilah_evidence','pilah_impact','pilah_verify']);
 const eager=Object.entries(server.tools||{}).filter(([,v])=>v?.eager===true).map(([k])=>k);
 assert.deepEqual(eager,[],'No full tool schema should be injected into every turn');
 assert.equal(server.env.PILAH_MCP_SCHEMA_PROFILE,'minimal');
 assert.ok(listed.some(x=>x.name==='pilah_context'&&x.inputSchema.required.includes('workspace')));
 assert.equal(server.force_all_tools_eager,undefined);
 assert.ok(!server.enabledTools&&!server.disabledTools);
});

test('Always-On policy explains lazy tool discovery, pilah_pilah namespace, and native-first no-call exit',()=>{
 assert.ok(ALWAYS_ON_POLICY.length<=225);
 assert.match(ALWAYS_ON_POLICY,/Native first; 0 calls/i);
 assert.match(ALWAYS_ON_POLICY,/pilah_impact\(workspace,changed\) via call_mcp_tool/i);
 assert.match(ALWAYS_ON_POLICY,/ServerName:\s*pilah_pilah/);
 assert.match(ALWAYS_ON_POLICY,/pilah_verify/);
 assert.match(ALWAYS_ON_POLICY,/Lazy tools/i);
 assert.match(ALWAYS_ON_POLICY,/no ungrounded chains/i);
});

test('On-demand skill does not demand PILAH use and documents lazy tool discovery',()=>{
 const s=read('skills/pilah/SKILL.md');
 assert.match(s,/0 calls/);
 assert.match(s,/all four tools are lazy-loaded/i);
 assert.match(s,/call_mcp_tool/);
 assert.ok(s.length<=3000,'Skill must remain progressive and compact');
});
