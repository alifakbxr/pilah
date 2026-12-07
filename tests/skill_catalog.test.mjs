import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {discoverSkills,parseSkillFrontmatter} from '../src/skill-catalog.mjs';
function fixture(){const root=fs.mkdtempSync(path.join(os.tmpdir(),'pilah-skill-catalog-'));const skill=(base,folder,name,description)=>{const dir=path.join(base,folder);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'SKILL.md'),'---\nname: '+name+'\ndescription: '+description+'\n---\n# body\n');return dir};return{root,skill,clean:()=>fs.rmSync(root,{recursive:true,force:true})}}
test('discovers workspace and global Skills for documented hosts without loading bodies',()=>{const f=fixture();try{const ws=path.join(f.root,'repo','packages','app');fs.mkdirSync(ws,{recursive:true});fs.mkdirSync(path.join(f.root,'repo','.git'),{recursive:true});fs.mkdirSync(path.join(f.root,'repo','.git'),{recursive:true});f.skill(path.join(f.root,'repo'),'.agents/skills/workspace-skill','workspace-skill','Use for workspace tasks');f.skill(path.join(f.root,'.gemini','config'),'skills/global-skill','global-skill','Use for global tasks');for(const host of ['app','cli','ide']){const r=discoverSkills({host,home:f.root,workspace:ws});assert.deepEqual(r.skills.map(x=>x.name),['workspace-skill','global-skill']);assert.ok(r.skills.every(x=>!('body'in x)))}}finally{f.clean()}});
test('recognizes CLI-only and legacy IDE roots only on documented surfaces',()=>{const f=fixture();try{f.skill(path.join(f.root,'.gemini','antigravity-cli'),'skills/cli-only','cli-only','CLI skill');f.skill(path.join(f.root,'.gemini','antigravity'),'skills/legacy-ide','legacy-ide','IDE legacy skill');assert.deepEqual(discoverSkills({host:'cli',home:f.root}).skills.map(x=>x.name),['cli-only']);assert.deepEqual(discoverSkills({host:'ide',home:f.root}).skills.map(x=>x.name),['legacy-ide']);assert.deepEqual(discoverSkills({host:'app',home:f.root}).skills,[])}finally{f.clean()}});
test('rejects malformed metadata and symlinked Skill folders/files',()=>{const f=fixture();try{const root=path.join(f.root,'.gemini','config','skills');fs.mkdirSync(root,{recursive:true});const bad=path.join(root,'bad');fs.mkdirSync(bad);fs.writeFileSync(path.join(bad,'SKILL.md'),'no frontmatter');const real=path.join(f.root,'real');fs.mkdirSync(real);fs.writeFileSync(path.join(real,'SKILL.md'),'---\nname: linked\ndescription: linked skill\n---');try{fs.symlinkSync(real,path.join(root,'linked-dir'),'dir')}catch{}fs.mkdirSync(path.join(root,'linked-file'),{recursive:true});try{fs.symlinkSync(path.join(real,'SKILL.md'),path.join(root,'linked-file','SKILL.md'))}catch{}assert.deepEqual(discoverSkills({host:'app',home:f.root}).skills,[])}finally{f.clean()}});
test('deduplicates names and rejects unknown hosts',()=>{const f=fixture();try{const ws=path.join(f.root,'repo');fs.mkdirSync(ws,{recursive:true});f.skill(ws,'.agents/skills/same','same','first');f.skill(path.join(f.root,'.gemini','config'),'skills/same','same','second');const dedup=discoverSkills({host:'ide',home:f.root,workspace:ws});assert.equal(dedup.skills.length,1);assert.equal(dedup.skills[0].source,'workspace');assert.throws(()=>discoverSkills({host:'desktop',home:f.root}),/host must be/)}finally{f.clean()}});
test('parses BOM and Windows CRLF; rejects duplicate and unsafe scalar fields',()=>{assert.deepEqual(parseSkillFrontmatter('\uFEFF---\r\nname: laravel-api\r\ndescription: "Laravel API validation"\r\n---\r\n'),{name:'laravel-api',description:'Laravel API validation'});assert.deepEqual(parseSkillFrontmatter("---\nname: docs\ndescription: 'Write it''s docs'\n---"),{name:'docs',description:"Write it's docs"});assert.equal(parseSkillFrontmatter('---\nname: docs\nname: other\ndescription: docs\n---'),null);assert.equal(parseSkillFrontmatter('---\nname: docs\ndescription: [unsafe]\n---'),null);assert.equal(parseSkillFrontmatter('---\nname: docs\ndescription: \n---'),null)});

test('discovers backward-compatible Antigravity customization folder aliases',()=>{
 const f=fixture();
 try{
  const ws=path.join(f.root,'repo','packages','app');fs.mkdirSync(ws,{recursive:true});fs.mkdirSync(path.join(f.root,'repo','.git'),{recursive:true});
  f.skill(path.join(f.root,'repo'),'.agent/skills/legacy-agent','legacy-agent','Legacy .agent skill');
  f.skill(path.join(f.root,'repo'),'_agents/skills/legacy-agents','legacy-agents','Legacy _agents skill');
  f.skill(path.join(f.root,'repo'),'_agent/skills/legacy-agent-singular','legacy-agent-singular','Legacy _agent skill');
  const r=discoverSkills({host:'ide',home:f.root,workspace:ws});
  assert.deepEqual(r.skills.map(x=>x.name),['legacy-agent','legacy-agents','legacy-agent-singular']);
 }finally{f.clean()}
});

test('stops workspace discovery at repository root and ignores unrelated parent folders',()=>{const f=fixture();try{const repo=path.join(f.root,'repo'),ws=path.join(repo,'services','api');fs.mkdirSync(ws,{recursive:true});fs.mkdirSync(path.join(repo,'.git'));f.skill(repo,'.agents/skills/repo-skill','repo-skill','Repository level Skill');f.skill(path.join(f.root,'outside'),'.agents/skills/outside-skill','outside-skill','Outside Skill');f.skill(ws,'.agents/skills/workspace-skill','workspace-skill','Workspace level Skill');const r=discoverSkills({host:'app',home:f.root,workspace:ws});assert.deepEqual(r.skills.map(x=>x.name),['workspace-skill','repo-skill'])}finally{f.clean()}});
test('scans one level by default and loads deeper Skills only through manifests',()=>{const f=fixture();try{const repo=path.join(f.root,'repo');fs.mkdirSync(path.join(repo,'.git'),{recursive:true});f.skill(repo,'.agents/skills/direct-skill','direct-skill','Direct Skill');f.skill(repo,'external/skills/external-skill','external-skill','External Skill');f.skill(repo,'external/nested/nested-skill','nested-skill','Nested Skill');fs.writeFileSync(path.join(repo,'.agents','skills.json'),JSON.stringify({entries:[{path:'external/skills',include_only:['external-skill']},{path:'external/nested',include_only:['nested-skill']}],exclude:['direct-skill']}));const r=discoverSkills({host:'ide',home:f.root,workspace:repo});assert.deepEqual(r.skills.map(x=>x.name),['external-skill','nested-skill'])}finally{f.clean()}});
test('discovers namespaced plugin Skills on App, CLI and IDE',()=>{const f=fixture();try{f.skill(path.join(f.root,'.gemini','config','plugins','code-tools'),'skills/review','review','Review code safely');fs.writeFileSync(path.join(f.root,'.gemini','config','plugins','code-tools','plugin.json'),JSON.stringify({name:'code-tools',version:'1.0.0'}));for(const host of ['app','cli','ide'])assert.ok(discoverSkills({host,home:f.root}).skills.some(x=>x.name==='code-tools:review'&&x.source==='plugin'),host)}finally{f.clean()}});
test('personal global manifest can include an external absolute Skill root',()=>{const f=fixture();try{f.skill(f.root,'shared-skills/laravel-api','laravel-api','Laravel API conventions');const config=path.join(f.root,'.gemini','config');fs.mkdirSync(config,{recursive:true});fs.writeFileSync(path.join(config,'skills.json'),JSON.stringify({entries:[{path:path.join(f.root,'shared-skills')}]}));assert.ok(discoverSkills({host:'app',home:f.root}).skills.some(x=>x.name==='laravel-api'&&x.source==='global-manifest'))}finally{f.clean()}});

test('supports personal customization folders inside shared repositories',()=>{const f=fixture();try{const repo=path.join(f.root,'repo'),ws=path.join(repo,'services','api');fs.mkdirSync(path.join(repo,'.git'),{recursive:true});fs.mkdirSync(ws,{recursive:true});fs.mkdirSync(path.join(repo,'.gemini'),{recursive:true});fs.writeFileSync(path.join(repo,'.gemini','config.json'),JSON.stringify({personal_customization_dir:'people/{user}'}));const who=process.env.USER||process.env.USERNAME||os.userInfo().username;f.skill(repo,path.join('people',who,'.agents/skills/personal-skill'),'personal-skill','Personal repository Skill');f.skill(repo,'.agents/skills/workspace-skill','workspace-skill','Workspace Skill');const r=discoverSkills({host:'app',home:f.root,workspace:ws});assert.deepEqual(r.skills.map(x=>x.name),['personal-skill','workspace-skill'])}finally{f.clean()}});
test('manifest include_only can explicitly name a deeper Skill path',()=>{const f=fixture();try{const repo=path.join(f.root,'repo');fs.mkdirSync(path.join(repo,'.git'),{recursive:true});f.skill(repo,'.agents/skills/direct-skill','direct-skill','Direct Skill');f.skill(repo,'.agents/skills/database/migrate-schema','migrate-schema','Nested migration Skill');fs.writeFileSync(path.join(repo,'.agents','skills.json'),JSON.stringify({entries:[{path:'.agents/skills',include_only:['database/migrate-schema']}]}));const r=discoverSkills({host:'app',home:f.root,workspace:repo});assert.deepEqual(r.skills.map(x=>x.name),['direct-skill','migrate-schema'])}finally{f.clean()}});
test('ignores plugin folders without a valid plugin manifest',()=>{const f=fixture();try{f.skill(path.join(f.root,'.gemini','config','plugins','unregistered'),'skills/hidden','hidden','Not an installed plugin');assert.deepEqual(discoverSkills({host:'app',home:f.root}).skills,[])}finally{f.clean()}});

test('parses folded and literal YAML description blocks used by real Skills',()=>{
 assert.deepEqual(parseSkillFrontmatter('---\nname: deploy-service\ndescription: >-\n  Deploy and verify a service. Use when\n  the user asks for a production rollout.\n---\n'),{name:'deploy-service',description:'Deploy and verify a service. Use when the user asks for a production rollout.'});
 assert.deepEqual(parseSkillFrontmatter('---\nname: runbook\ndescription: |\n  Follow the checklist.\n  Verify each step.\n---\n'),{name:'runbook',description:'Follow the checklist.\nVerify each step.'});
});
test('rejects Skill metadata whose name does not match its containing folder',()=>{
 const f=fixture();try{f.skill(path.join(f.root,'.gemini','config'),'skills/folder-name','different-name','Description');assert.deepEqual(discoverSkills({host:'app',home:f.root}).skills,[])}finally{f.clean()}
});

test('personal folder manifests resolve relative paths from the repository root',()=>{const f=fixture();try{const repo=path.join(f.root,'repo'),ws=path.join(repo,'apps','web'),personal=path.join(repo,'people',process.env.USER||process.env.USERNAME||os.userInfo().username);fs.mkdirSync(path.join(repo,'.git'),{recursive:true});fs.mkdirSync(ws,{recursive:true});fs.mkdirSync(path.join(personal,'.agents'),{recursive:true});fs.mkdirSync(path.join(repo,'.gemini'),{recursive:true});fs.writeFileSync(path.join(repo,'.gemini','config.json'),JSON.stringify({personal_customization_dir:'people/{user}'}));f.skill(repo,path.join('people',process.env.USER||process.env.USERNAME||os.userInfo().username,'.agents/skills/personal-skill'),'personal-skill','Personal Skill');f.skill(repo,'shared-skills/external-skill','external-skill','External Skill');fs.writeFileSync(path.join(personal,'.agents','skills.json'),JSON.stringify({entries:[{path:'shared-skills'}]}));const r=discoverSkills({host:'app',home:f.root,workspace:ws});assert.ok(r.skills.some(x=>x.name==='external-skill'&&x.source==='personal-workspace'))}finally{f.clean()}});

test('preserves manual-only Skill metadata without auto-recommending it',()=>{
 const parsed=parseSkillFrontmatter('---\nname: manual-review\ndescription: Review deployment changes and release risks\ndisable-model-invocation: true\n---\n');
 assert.deepEqual(parsed,{name:'manual-review',description:'Review deployment changes and release risks',disableModelInvocation:true});
});

test('manifest entries can point directly to one Skill.md file',()=>{const f=fixture();try{const repo=path.join(f.root,'repo');fs.mkdirSync(path.join(repo,'.git'),{recursive:true});f.skill(repo,'.agents/skills/single-file','single-file','A directly referenced Skill');fs.writeFileSync(path.join(repo,'.agents','skills.json'),JSON.stringify({entries:[{path:'.agents/skills/single-file/SKILL.md'}]}));const r=discoverSkills({host:'app',home:f.root,workspace:repo});assert.deepEqual(r.skills.map(x=>x.name),['single-file'])}finally{f.clean()}});

test('CLI-only Skills outrank workspace/global Skills and ignore manifest excludes',()=>{const f=fixture();try{const repo=path.join(f.root,'repo');fs.mkdirSync(path.join(repo,'.git'),{recursive:true});f.skill(repo,'.agents/skills/shared-skill','shared-skill','Workspace Skill');f.skill(path.join(f.root,'.gemini','antigravity-cli'),'skills/shared-skill','shared-skill','CLI Skill');fs.mkdirSync(path.join(repo,'.agents'),{recursive:true});fs.writeFileSync(path.join(repo,'.agents','skills.json'),JSON.stringify({exclude:['shared-skill']}));const r=discoverSkills({host:'cli',home:f.root,workspace:repo});assert.deepEqual(r.skills.map(x=>x.source),['cli-only'])}finally{f.clean()}});
test('discovers host surface from transcriptPath when host is omitted',()=>{const f=fixture();try{f.skill(path.join(f.root,'.gemini','antigravity-cli'),'skills/cli-helper','cli-helper','CLI terminal workflow helper');const r=discoverSkills({home:f.root,transcriptPath:path.join(f.root,'.gemini','antigravity-cli','brain','conv','transcript.jsonl')});assert.equal(r.host,'cli');assert.equal(r.skills[0].source,'cli-only')}finally{f.clean()}});
test('inherited personal manifests resolve entries relative to their containing config directory',()=>{const f=fixture();try{const config=path.join(f.root,'.gemini','config');fs.mkdirSync(config,{recursive:true});const other=path.join(f.root,'other-config');fs.mkdirSync(other,{recursive:true});f.skill(other,'shared-skills/shared-helper','shared-helper','Shared helper Skill');fs.writeFileSync(path.join(other,'skills.json'),JSON.stringify({entries:[{path:'shared-skills'}]}));fs.writeFileSync(path.join(config,'skills.json'),JSON.stringify({inherits:[{path:path.join(other,'skills.json')}]}));const r=discoverSkills({host:'app',home:f.root});assert.ok(r.skills.some(x=>x.name==='shared-helper'&&x.source==='global-manifest'))}finally{f.clean()}});

test('discovers workspace plugins with optional names and Antigravity plugin manifests',()=>{const f=fixture();try{const repo=path.join(f.root,'repo'),ws=path.join(repo,'apps','web'),plugin=path.join(repo,'.agents','plugins','workspace-tool');fs.mkdirSync(path.join(repo,'.git'),{recursive:true});fs.mkdirSync(ws,{recursive:true});fs.mkdirSync(path.join(plugin,'.antigravity-plugin'),{recursive:true});fs.writeFileSync(path.join(plugin,'.antigravity-plugin','plugin.json'),JSON.stringify({version:'1.0.0'}));const skill=path.join(plugin,'skills','review');fs.mkdirSync(skill,{recursive:true});fs.writeFileSync(path.join(skill,'SKILL.md'),'---\nname: review\ndescription: Review code changes and security issues\n---\n');const r=discoverSkills({host:'app',home:f.root,workspace:ws});assert.ok(r.skills.some(x=>x.name==='workspace-tool:review'&&x.source==='workspace-plugin'))}finally{f.clean()}});
test('discovers plugins from plugins.json and honors plugin include_only and exclude',()=>{const f=fixture();try{const shared=path.join(f.root,'shared-plugins');for(const name of ['selected-plugin','ignored-plugin']){const dir=path.join(shared,name);fs.mkdirSync(path.join(dir,'skills','helper'),{recursive:true});fs.writeFileSync(path.join(dir,'plugin.json'),JSON.stringify({version:'1.0.0'}));fs.writeFileSync(path.join(dir,'skills','helper','SKILL.md'),'---\nname: helper\ndescription: Plugin helper workflow\n---\n')}const config=path.join(f.root,'.gemini','config');fs.mkdirSync(config,{recursive:true});fs.writeFileSync(path.join(config,'plugins.json'),JSON.stringify({entries:[{path:shared,include_only:['selected-plugin']}]}));const r=discoverSkills({host:'app',home:f.root});assert.deepEqual(r.skills.map(x=>x.name),['selected-plugin:helper']);assert.equal(r.skills[0].source,'plugin')}finally{f.clean()}});
test('plugin manifest exclusions apply across installed plugin roots',()=>{const f=fixture();try{const plugin=path.join(f.root,'.gemini','config','plugins','hidden-plugin');fs.mkdirSync(path.join(plugin,'skills','helper'),{recursive:true});fs.writeFileSync(path.join(plugin,'plugin.json'),JSON.stringify({name:'hidden-plugin'}));fs.writeFileSync(path.join(plugin,'skills','helper','SKILL.md'),'---\nname: helper\ndescription: Plugin helper workflow\n---\n');const config=path.join(f.root,'.gemini','config');fs.writeFileSync(path.join(config,'plugins.json'),JSON.stringify({exclude:['hidden-plugin']}));assert.deepEqual(discoverSkills({host:'app',home:f.root}).skills,[])}finally{f.clean()}});

test('discovers extra plugin Skill roots declared by plugin.json',()=>{const f=fixture();try{const plugin=path.join(f.root,'.gemini','config','plugins','extended-plugin');fs.mkdirSync(path.join(plugin,'.antigravity-plugin'),{recursive:true});fs.writeFileSync(path.join(plugin,'.antigravity-plugin','plugin.json'),JSON.stringify({name:'extended-plugin',skills:['./extra-skills']}));const skill=path.join(plugin,'extra-skills','custom-linter');fs.mkdirSync(skill,{recursive:true});fs.writeFileSync(path.join(skill,'SKILL.md'),'---\nname: custom-linter\ndescription: Review code quality and linting issues\n---\n');const r=discoverSkills({host:'app',home:f.root});assert.ok(r.skills.some(x=>x.name==='extended-plugin:custom-linter'&&x.source==='plugin'))}finally{f.clean()}});


test('preserves a plugin Skill when global Skills fill the catalog',()=>{
 const f=fixture();
 try{
  const globalRoot=path.join(f.root,'.gemini','config','skills');
  for(let i=1;i<=200;i++){
   const name=`global-${String(i).padStart(3,'0')}`;
   f.skill(globalRoot,name,name,`Global Skill ${i}`);
  }
  const plugin=path.join(f.root,'.gemini','config','plugins','pilah');
  fs.mkdirSync(plugin,{recursive:true});
  fs.writeFileSync(path.join(plugin,'plugin.json'),JSON.stringify({name:'pilah'}));
  f.skill(plugin,'skills/pilah','pilah','Pilah plugin workflow');

  const first=discoverSkills({host:'ide',home:f.root});
  const second=discoverSkills({host:'ide',home:f.root});

  assert.equal(first.skills.length,200);
  assert.equal(first.skills.filter(x=>x.source==='global').length,199);
  assert.ok(first.skills.some(x=>x.name==='pilah:pilah'&&x.source==='plugin'));
  assert.deepEqual(first.skills.map(x=>x.name),second.skills.map(x=>x.name));
 }finally{f.clean()}
});

test('preserves a plugin Skill when global manifest Skills fill the catalog',()=>{
 const f=fixture();
 try{
  const shared=path.join(f.root,'shared-skills');
  for(let i=1;i<=200;i++){
   const name=`manifest-${String(i).padStart(3,'0')}`;
   f.skill(shared,name,name,`Manifest Skill ${i}`);
  }

  const config=path.join(f.root,'.gemini','config');
  fs.mkdirSync(config,{recursive:true});
  fs.writeFileSync(path.join(config,'skills.json'),JSON.stringify({
   entries:[{path:shared}]
  }));

  const plugin=path.join(config,'plugins','pilah');
  fs.mkdirSync(plugin,{recursive:true});
  fs.writeFileSync(path.join(plugin,'plugin.json'),JSON.stringify({name:'pilah'}));
  f.skill(plugin,'skills/pilah','pilah','Pilah plugin workflow');

  const result=discoverSkills({host:'ide',home:f.root});

  assert.equal(result.skills.length,200);
  assert.equal(result.skills.filter(x=>x.source==='global-manifest').length,199);
  assert.ok(result.skills.some(x=>x.name==='pilah:pilah'&&x.source==='plugin'));
 }finally{f.clean()}
});

test('does not displace workspace Skills for a lower-priority global plugin',()=>{
 const f=fixture();
 try{
  const repo=path.join(f.root,'repo');
  fs.mkdirSync(path.join(repo,'.git'),{recursive:true});

  const workspace=path.join(repo,'.agents','skills');
  for(let i=1;i<=200;i++){
   const name=`workspace-${String(i).padStart(3,'0')}`;
   f.skill(workspace,name,name,`Workspace Skill ${i}`);
  }

  const plugin=path.join(f.root,'.gemini','config','plugins','pilah');
  fs.mkdirSync(plugin,{recursive:true});
  fs.writeFileSync(path.join(plugin,'plugin.json'),JSON.stringify({name:'pilah'}));
  f.skill(plugin,'skills/pilah','pilah','Pilah plugin workflow');

  const result=discoverSkills({
   host:'ide',
   home:f.root,
   workspace:repo
  });

  assert.equal(result.skills.length,200);
  assert.ok(result.skills.every(x=>x.source==='workspace'));
  assert.ok(!result.skills.some(x=>x.name==='pilah:pilah'));
 }finally{f.clean()}
});

test('reserves one catalog slot for each global plugin, not each plugin Skill',()=>{
 const f=fixture();
 try{
  const globalRoot=path.join(f.root,'.gemini','config','skills');
  for(let i=1;i<=200;i++){
   const name=`global-${String(i).padStart(3,'0')}`;
   f.skill(globalRoot,name,name,`Global Skill ${i}`);
  }

  const pluginsRoot=path.join(f.root,'.gemini','config','plugins');
  const addPlugin=(pluginName,skillNames)=>{
   const plugin=path.join(pluginsRoot,pluginName);
   fs.mkdirSync(plugin,{recursive:true});
   fs.writeFileSync(path.join(plugin,'plugin.json'),JSON.stringify({name:pluginName}));
   for(const skillName of skillNames){
    f.skill(plugin,`skills/${skillName}`,skillName,`${pluginName} workflow ${skillName}`);
   }
  };
  addPlugin('alpha-plugin',['alpha-one','alpha-two','alpha-three']);
  addPlugin('beta-plugin',['beta-helper']);
  addPlugin('pilah',['pilah']);

  const result=discoverSkills({host:'ide',home:f.root});
  const pluginSkills=result.skills.filter(skill=>skill.source==='plugin');

  assert.equal(result.skills.length,200);
  assert.equal(result.skills.filter(skill=>skill.source==='global').length,197);
  assert.deepEqual(
   [...new Set(pluginSkills.map(skill=>skill.plugin))].sort(),
   ['alpha-plugin','beta-plugin','pilah']
  );
  assert.equal(pluginSkills.length,3);
  assert.ok(pluginSkills.some(skill=>skill.name==='pilah:pilah'));
  assert.equal(pluginSkills.filter(skill=>skill.plugin==='alpha-plugin').length,1);
 }finally{f.clean()}
});

test('does not reserve catalog slots for excluded global plugins',()=>{
 const f=fixture();
 try{
  const globalRoot=path.join(f.root,'.gemini','config','skills');
  for(let i=1;i<=200;i++){
   const name=`global-${String(i).padStart(3,'0')}`;
   f.skill(globalRoot,name,name,`Global Skill ${i}`);
  }

  const config=path.join(f.root,'.gemini','config');
  const pluginsRoot=path.join(config,'plugins');
  for(const pluginName of ['active-one','excluded-plugin','pilah']){
   const plugin=path.join(pluginsRoot,pluginName);
   fs.mkdirSync(plugin,{recursive:true});
   fs.writeFileSync(path.join(plugin,'plugin.json'),JSON.stringify({name:pluginName}));
   f.skill(plugin,`skills/${pluginName}`,pluginName,`${pluginName} workflow`);
  }
  fs.writeFileSync(path.join(config,'plugins.json'),JSON.stringify({exclude:['excluded-plugin']}));

  const result=discoverSkills({host:'ide',home:f.root});
  const pluginSkills=result.skills.filter(skill=>skill.source==='plugin');

  assert.equal(result.skills.length,200);
  assert.ok(pluginSkills.some(skill=>skill.name==='active-one:active-one'));
  assert.ok(pluginSkills.some(skill=>skill.name==='pilah:pilah'));
  assert.ok(!pluginSkills.some(skill=>skill.plugin==='excluded-plugin'));
  assert.equal(pluginSkills.length,2);
 }finally{f.clean()}
});

test('does not displace personal customization Skills for a lower-priority global plugin',()=>{
 const f=fixture();
 try{
  const repo=path.join(f.root,'repo');
  const who=process.env.USER||process.env.USERNAME||os.userInfo().username;
  fs.mkdirSync(path.join(repo,'.git'),{recursive:true});
  fs.mkdirSync(path.join(repo,'.gemini'),{recursive:true});
  fs.writeFileSync(
   path.join(repo,'.gemini','config.json'),
   JSON.stringify({personal_customization_dir:'people/{user}'})
  );

  const personalRoot=path.join(repo,'people',who,'.agents','skills');
  for(let i=1;i<=200;i++){
   const name=`personal-${String(i).padStart(3,'0')}`;
   f.skill(personalRoot,name,name,`Personal Skill ${i}`);
  }

  const plugin=path.join(f.root,'.gemini','config','plugins','pilah');
  fs.mkdirSync(plugin,{recursive:true});
  fs.writeFileSync(path.join(plugin,'plugin.json'),JSON.stringify({name:'pilah'}));
  f.skill(plugin,'skills/pilah','pilah','Pilah plugin workflow');

  const result=discoverSkills({
   host:'ide',
   home:f.root,
   workspace:repo
  });

  assert.equal(result.skills.length,200);
  assert.ok(result.skills.every(skill=>skill.source==='personal-workspace'));
  assert.ok(!result.skills.some(skill=>skill.name==='pilah:pilah'));
 }finally{f.clean()}
});
