import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {readSafeBytesFile} from './security.mjs';
import {loadSkillMetadataCache,saveSkillMetadataCache} from './skill-metadata-cache.mjs';

const HOSTS=new Set(['app','cli','ide']),ALIASES=['.agents','.agent','_agents','_agent'];
const MAX_SKILLS=200,MAX_SKILL_BYTES=16*1024,MAX_ANCESTORS=32,MAX_CACHE_ENTRIES=400;
const MAX_MANIFEST_BYTES=64*1024,MAX_MANIFEST_DEPTH=4,MAX_MANIFESTS=64,MAX_MANIFEST_ENTRIES=256,MAX_SKILL_CANDIDATES=800,MAX_PLUGIN_DIRS=100;
function safeDir(p,diagnostics=null){try{const s=fs.statSync(p);if(!s.isDirectory()){diagnostics?.push({path:p,reason:'not_a_directory'});return false}return true}catch(e){try{const ls=fs.lstatSync(p);if(ls.isSymbolicLink())diagnostics?.push({path:p,reason:'dangling_symlink'});else diagnostics?.push({path:p,reason:e?.code||'stat_error'});}catch{}return false}}
function safeFile(p,max=MAX_MANIFEST_BYTES,diagnostics=null){try{const s=fs.statSync(p);if(!s.isFile()){diagnostics?.push({path:p,reason:'not_a_file'});return false}if(s.size>max){diagnostics?.push({path:p,reason:'oversized_file'});return false}return true}catch(e){try{const ls=fs.lstatSync(p);if(ls.isSymbolicLink())diagnostics?.push({path:p,reason:'dangling_symlink'});}catch{}return false}}
function safeChain(dir,boundary){const target=path.resolve(dir),base=path.resolve(boundary),rel=path.relative(base,target);if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))return false;try{const real=fs.realpathSync(target);return fs.statSync(real).isDirectory();}catch{return false}}
function scalar(raw){let v=raw.trim();if(!v)return '';if(v.startsWith('"')){try{const x=JSON.parse(v);return typeof x==='string'?x:null}catch{return null}}if(v.startsWith("'"))return v.endsWith("'")&&v.length>=2?v.slice(1,-1).replace(/''/g,"'"):null;if(/^[|>&*!{}\[\],]/.test(v))return null;return v.replace(/\s+#.*$/,'').trim()}
export function parseSkillFrontmatter(text){
 if(typeof text!=='string')return null;
 const lines=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n');
 if(lines[0]!=='---')return null;
 const close=lines.indexOf('---',1);if(close<0)return null;
 const fields={};
 for(let i=1;i<close;i++){
  const line=lines[i];if(!line.trim()||line.trimStart().startsWith('#'))continue;
  const match=line.match(/^([a-z][a-z0-9_-]*):\s*(.*?)\s*$/i);if(!match)continue;
  const key=match[1].toLowerCase();if(!['name','description','disable-model-invocation'].includes(key))continue;
  if(Object.hasOwn(fields,key))return null;
  let value;
  if(key==='disable-model-invocation'){if(!['true','false'].includes(match[2]))return null;value=match[2]==='true'}
  else if(key==='description'&&/^(?:>|\|)(?:[-+])?$/.test(match[2])){
   const literal=match[2].startsWith('|'),parts=[];
   while(i+1<close&&(/^\s+/.test(lines[i+1])||!lines[i+1].trim())){i++;if(lines[i].trim())parts.push(lines[i].trim())}
   value=literal?parts.join('\n'):parts.join(' ');
  }else value=scalar(match[2]);
  if(value===null)return null;fields[key]=value;
 }
 if(!fields.name||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fields.name)||fields.name.length>64||!fields.description||fields.description.length>1024||/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(fields.description))return null;
 return{name:fields.name,description:fields.description,...(fields['disable-model-invocation']===true?{disableModelInvocation:true}:{})};
}
function readSkill(dir,source,cache,{plugin=null,diagnostics=null}={}){if(!safeDir(dir,diagnostics))return null;const file=path.join(dir,'SKILL.md');let before;try{before=fs.statSync(file)}catch{try{if(fs.lstatSync(file).isSymbolicLink())diagnostics?.push({path:file,reason:'dangling_symlink'});}catch{}return null}if(!before.isFile()||before.size>MAX_SKILL_BYTES){diagnostics?.push({path:file,reason:before.size>MAX_SKILL_BYTES?'oversized_skill':'not_a_file'});return null}const realFile=(()=>{try{return fs.realpathSync(file)}catch{return file}})();const realHash=crypto.createHash('sha256').update(realFile).digest('hex');const cacheKey=crypto.createHash('sha256').update(file).digest('hex'),signature=[before.dev,before.ino,before.size,before.mtimeMs,before.ctimeMs,realHash].join(':'),cached=cache.entries.get(cacheKey);let metadata;if(cached?.signature===signature){cache.hits++;metadata=cached.metadata}else{cache.misses++;const read=readSafeBytesFile(realFile,{maxBytes:MAX_SKILL_BYTES,checkParentDir:false});if(!read.ok){diagnostics?.push({path:file,reason:read.reason||'unreadable_skill'});return null}metadata=parseSkillFrontmatter(read.bytes.toString('utf8'));if(!metadata||path.basename(dir)!==metadata.name){diagnostics?.push({path:file,reason:metadata?'folder_name_mismatch':'invalid_frontmatter'});cache.entries.delete(cacheKey);cache.dirty=true;return null}if(cache.entries.size>=MAX_CACHE_ENTRIES&&!cache.entries.has(cacheKey))cache.entries.delete(cache.entries.keys().next().value);cache.entries.delete(cacheKey);cache.entries.set(cacheKey,{signature,metadata});cache.dirty=true}const namespace=plugin?plugin.toLowerCase().replace(/[^a-z0-9-]/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,''):'';return{...metadata,name:namespace?namespace+':'+metadata.name:metadata.name,source,plugin:namespace||undefined,filePath:file,resolvedPath:realFile,isSymlink:realFile!==path.resolve(file)}}
function addRoot(a,dir,source,extra={}){const resolved=path.resolve(dir);if(!a.some(x=>x.path===resolved&&x.source===source))a.push({path:resolved,source,...extra})}
function repoBoundary(workspace){const start=path.resolve(workspace);if(!safeDir(start))return start;let cur=start;for(let i=0;i<MAX_ANCESTORS;i++){const marker=path.join(cur,'.git');try{const s=fs.lstatSync(marker);if(!s.isSymbolicLink()&&(s.isDirectory()||s.isFile()))return cur}catch{}const parent=path.dirname(cur);if(parent===cur)break;cur=parent}return start}
function workspaceLevels(workspace){if(typeof workspace!=='string'||!workspace.trim()||!path.isAbsolute(workspace))return{levels:[],repoRoot:null};const start=path.resolve(workspace),repoRoot=repoBoundary(start),levels=[];let cur=start;for(let i=0;i<MAX_ANCESTORS;i++){if(!safeDir(cur))break;levels.push(cur);if(cur===repoRoot)break;const parent=path.dirname(cur);if(parent===cur)break;cur=parent}return{levels,repoRoot}}
function readJson(file,max=MAX_MANIFEST_BYTES,boundary=path.parse(path.resolve(file)).root){if(!safeFile(file,max)||!safeChain(path.dirname(file),boundary))return null;try{const r=readSafeBytesFile(file,{maxBytes:max,checkParentDir:false});if(!r.ok)return null;const x=JSON.parse(r.bytes.toString('utf8'));return x&&typeof x==='object'&&!Array.isArray(x)?x:null}catch{return null}}
function validList(v){return Array.isArray(v)&&v.length<=200&&v.every(x=>typeof x==='string'&&x.length>0&&x.length<=512&&!x.includes('\0'))}
function matchesFilter(skill,filters){if(!filters||!filters.length)return true;const name=skill.name.split(':').at(-1),rel=skill.relativePath||name;return filters.includes(name)||filters.includes(skill.name)||filters.includes(rel)}
function scanSkillRoot(root,source,boundary,cache,{plugin=null,includeOnly=null,exclude=[],diagnostics=null,visitedRealDirs=new Set()}={}){if(!safeChain(root,boundary))return[];const realRoot=(()=>{try{return fs.realpathSync(root)}catch{return null}})();if(!realRoot||visitedRealDirs.has(realRoot))return[];visitedRealDirs.add(realRoot);const found=[],direct=path.join(root,'SKILL.md');if(safeFile(direct,MAX_SKILL_BYTES,diagnostics)){const item=readSkill(root,source,cache,{plugin,diagnostics});if(item){item.relativePath=path.basename(root);if(matchesFilter(item,includeOnly)&&!(exclude.length&&(exclude.includes(item.name)||exclude.includes(item.relativePath))))found.push(item)}return found}let entries;try{entries=fs.readdirSync(root,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).slice(0,MAX_SKILLS)}catch{return found}for(const e of entries){if(found.length>=MAX_SKILLS)break;if(e.name.startsWith('.'))continue;const child=path.join(root,e.name);if(!safeDir(child,diagnostics))continue;const item=readSkill(child,source,cache,{plugin,diagnostics});if(!item)continue;item.relativePath=e.name;if(matchesFilter(item,includeOnly)&&!exclude.includes(e.name)&&!exclude.includes(item.name))found.push(item)}return found}
function discoverManifest(file,{kind,repoRoot,cache,state,depth=0,seen=new Set(),boundary=null,source:manifestSource=null}={}){if(depth>=MAX_MANIFEST_DEPTH||state.manifests>=MAX_MANIFESTS||state.entries>=MAX_MANIFEST_ENTRIES)return[];const absolute=path.resolve(file);if(seen.has(absolute))return[];seen.add(absolute);state.manifests++;const manifestBoundary=boundary|| (kind==='personal'?path.dirname(absolute):repoRoot||path.parse(absolute).root);const doc=readJson(absolute,MAX_MANIFEST_BYTES,manifestBoundary);if(!doc)return[];const parent=path.dirname(absolute),base=kind==='personal'?parent:kind==='personal-workspace'?repoRoot:kind==='inherited'?(ALIASES.includes(path.basename(parent))?path.dirname(parent):parent):path.dirname(parent),entryBoundary=kind==='personal'?base:(repoRoot||base),out=[];if(Array.isArray(doc.inherits))for(const inherited of doc.inherits.slice(0,32)){if(!inherited||typeof inherited.path!=='string'||!path.isAbsolute(inherited.path)||inherited.path.length>4096)continue;const items=discoverManifest(inherited.path,{kind:'inherited',repoRoot:null,cache,state,depth:depth+1,seen,boundary:path.parse(path.resolve(inherited.path)).root,source:manifestSource}),filter=validList(inherited.include_only)?inherited.include_only:null;out.push(...(filter?items.filter(x=>matchesFilter(x,filter)):items))}if(Array.isArray(doc.entries))for(const entry of doc.entries.slice(0,Math.min(100,MAX_MANIFEST_ENTRIES-state.entries))){state.entries++;if(!entry||typeof entry.path!=='string'||entry.path.length>4096)continue;const includeOnly=validList(entry.include_only)?entry.include_only:null,exclude=validList(entry.exclude)?entry.exclude:[],absoluteEntry=path.isAbsolute(entry.path),target=path.resolve(base,entry.path);let root=absoluteEntry?path.resolve(entry.path):target;if(!absoluteEntry&&!safeDir(root)&&repoRoot)root=path.resolve(repoRoot,entry.path);const rootBoundary=absoluteEntry?path.parse(root).root:entryBoundary,source=manifestSource||(kind==='personal-workspace'?'personal-workspace':kind==='personal'?'global-manifest':'workspace-manifest');if(path.basename(root)==='SKILL.md'){const dir=path.dirname(root),rel=path.relative(base,root).split(path.sep).join('/');if(safeChain(dir,rootBoundary)){const item=readSkill(dir,source,cache);if(item){item.relativePath=rel;if(matchesFilter(item,includeOnly)&&!exclude.includes(item.name)&&!exclude.includes(rel))out.push(item)}}}else out.push(...scanSkillRoot(root,source,rootBoundary,cache,{includeOnly,exclude}));if(includeOnly)for(const nested of includeOnly.filter(x=>x.includes('/'))){const nestedRoot=path.resolve(root,nested),rel=path.relative(root,nestedRoot);if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)||!safeChain(nestedRoot,rootBoundary))continue;const item=readSkill(nestedRoot,source,cache);if(item){item.relativePath=rel.split(path.sep).join('/');if(!exclude.includes(item.relativePath)&&!exclude.includes(item.name))out.push(item)}}}if(validList(doc.exclude))state.excludes.push(...doc.exclude);return out}
function readPluginManifest(pluginDir,boundary){
 if(!safeChain(pluginDir,boundary))return null;
 const files=[path.join(pluginDir,'.antigravity-plugin','plugin.json'),path.join(pluginDir,'plugin.json')];
 for(const file of files){
  const doc=readJson(file,32*1024,boundary);if(!doc)continue;
  const name=doc.name===undefined?path.basename(pluginDir):doc.name;
  if(typeof name!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name))continue;
  const extras=typeof doc.skills==='string'?[doc.skills]:Array.isArray(doc.skills)?doc.skills.slice(0,32):[];
  const skillRoots=[path.join(pluginDir,'skills')];
  for(const raw of extras){
   if(typeof raw!=='string'||!raw.trim()||raw.length>512||path.isAbsolute(raw)||raw.includes('\0')||raw.split(/[\\/]/).includes('..'))continue;
   const resolved=path.resolve(pluginDir,raw);
   if(!skillRoots.includes(resolved))skillRoots.push(resolved);
  }
  return{dir:pluginDir,name,folder:path.basename(pluginDir),skillRoots};
 }
 return null;
}
function scanPluginContainer(container,cache,{includeOnly=null,exclude=[],limit=MAX_SKILL_CANDIDATES}={}){
 const {path:containerPath,source,boundary}=container;if(!safeChain(containerPath,boundary)||limit<=0)return[];
 const direct=readPluginManifest(containerPath,boundary),plugins=[];
 if(direct)plugins.push(direct);
 else{
  let entries=[];try{entries=fs.readdirSync(containerPath,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).slice(0,MAX_PLUGIN_DIRS)}catch{return[]}
  for(const entry of entries){if(plugins.length>=MAX_PLUGIN_DIRS)break;if(!entry.isDirectory()||entry.isSymbolicLink()||entry.name.startsWith('.'))continue;const plugin=readPluginManifest(path.join(containerPath,entry.name),boundary);if(plugin)plugins.push(plugin)}
 }
 const result=[];
 for(const plugin of plugins){
  if(result.length>=limit)break;
  if(includeOnly?.length&&!includeOnly.includes(plugin.folder)&&!includeOnly.includes(plugin.name))continue;
  if(exclude.includes(plugin.folder)||exclude.includes(plugin.name))continue;
  for(const skillsRoot of plugin.skillRoots){
   if(result.length>=limit)break;
   if(!safeChain(skillsRoot,plugin.dir))continue;
   const skills=scanSkillRoot(skillsRoot,source,plugin.dir,cache,{plugin:plugin.name}).slice(0,limit-result.length);
   for(const skill of skills){skill.pluginFolder=plugin.folder;result.push(skill)}
  }
 }
 return result;
}
function discoverPluginManifest(file,{kind,repoRoot,cache,state,depth=0,seen=new Set(),boundary=null,source:manifestSource=null}={}){
 if(depth>=MAX_MANIFEST_DEPTH||state.manifests>=MAX_MANIFESTS||state.entries>=MAX_MANIFEST_ENTRIES)return[];
 const absolute=path.resolve(file);if(seen.has(absolute))return[];seen.add(absolute);state.manifests++;
 const manifestBoundary=boundary||(kind==='personal'?path.dirname(absolute):repoRoot||path.parse(absolute).root);
 const doc=readJson(absolute,MAX_MANIFEST_BYTES,manifestBoundary);if(!doc)return[];
 const parent=path.dirname(absolute),base=kind==='personal'?parent:kind==='personal-workspace'?repoRoot:kind==='inherited'?(ALIASES.includes(path.basename(parent))?path.dirname(parent):parent):path.dirname(parent),entryBoundary=kind==='personal'?base:(repoRoot||base),out=[];
 if(Array.isArray(doc.inherits))for(const inherited of doc.inherits.slice(0,32)){
  if(!inherited||typeof inherited.path!=='string'||!path.isAbsolute(inherited.path)||inherited.path.length>4096)continue;
  const items=discoverPluginManifest(inherited.path,{kind:'inherited',repoRoot:null,cache,state,depth:depth+1,seen,boundary:path.parse(path.resolve(inherited.path)).root,source:manifestSource});
  const filter=validList(inherited.include_only)?inherited.include_only:null;
  out.push(...(filter?items.filter(x=>filter.includes(x.plugin)||filter.includes(x.pluginFolder)):items));
 }
 if(Array.isArray(doc.entries))for(const entry of doc.entries.slice(0,Math.min(100,MAX_MANIFEST_ENTRIES-state.entries))){
  state.entries++;if(!entry||typeof entry.path!=='string'||entry.path.length>4096)continue;
  const includeOnly=validList(entry.include_only)?entry.include_only:null,exclude=validList(entry.exclude)?entry.exclude:[],absoluteEntry=path.isAbsolute(entry.path),target=path.resolve(base,entry.path);
  let root=absoluteEntry?path.resolve(entry.path):target;if(!absoluteEntry&&!safeDir(root)&&repoRoot)root=path.resolve(repoRoot,entry.path);
  const rootBoundary=absoluteEntry?path.parse(root).root:entryBoundary,source=manifestSource||(kind==='personal-workspace'?'personal-plugin':kind==='personal'?'plugin':'workspace-plugin');
  out.push(...scanPluginContainer({path:root,source,boundary:rootBoundary},cache,{includeOnly,exclude,limit:MAX_SKILL_CANDIDATES-out.length}));
 }
 if(validList(doc.exclude))state.excludes.push(...doc.exclude);
 return out;
}
function getRoots({host,home,workspace}){
 const roots=[],pluginContainers=[],manifests=[],pluginManifests=[];
 const {levels,repoRoot}=workspaceLevels(workspace);
 for(const level of levels)for(const alias of ALIASES){
  const custom=path.join(level,alias);
  addRoot(roots,path.join(custom,'skills'),'workspace');
  const skillManifest=path.join(custom,'skills.json');if(safeFile(skillManifest))manifests.push(skillManifest);
  pluginContainers.push({path:path.join(custom,'plugins'),source:'workspace-plugin',boundary:repoRoot||level});
  const pluginManifest=path.join(custom,'plugins.json');if(safeFile(pluginManifest))pluginManifests.push(pluginManifest);
 }
 let personalRoot=null;
 if(repoRoot){
  const configFile=path.join(repoRoot,'.gemini','config.json'),configDoc=readJson(configFile,16*1024,repoRoot),raw=configDoc?.personal_customization_dir;
  if(typeof raw==='string'&&raw.length<=512&&!path.isAbsolute(raw)){
   let username=process.env.USER||process.env.USERNAME||'';if(!username)try{username=os.userInfo().username}catch{}
   const relative=raw.replaceAll('{user}',username);
   if((!raw.includes('{user}')||username)&&relative&&!relative.includes('{')&&!relative.includes('}')&&!relative.split(/[\\/]/).includes('..')){
    const candidate=path.resolve(repoRoot,relative);
    if(safeChain(candidate,repoRoot)){
     personalRoot=candidate;
     for(const alias of ALIASES){
      const custom=path.join(candidate,alias);
      addRoot(roots,path.join(custom,'skills'),'personal-workspace');
      const skillManifest=path.join(custom,'skills.json');if(safeFile(skillManifest))manifests.unshift(skillManifest);
      pluginContainers.unshift({path:path.join(custom,'plugins'),source:'personal-plugin',boundary:repoRoot});
      const pluginManifest=path.join(custom,'plugins.json');if(safeFile(pluginManifest))pluginManifests.unshift(pluginManifest);
     }
    }
   }
  }
 }
 const config=path.join(home,'.gemini','config');
 if(host==='cli'){
  addRoot(roots,path.join(home,'.gemini','antigravity-cli','skills'),'cli-only');
  addRoot(roots,path.join(home,'.gemini','skills'),'cli-only');
 }
 addRoot(roots,path.join(config,'skills'),'global');
 addRoot(roots,path.join(home,'.agents','skills'),'user-agents');
 if(host==='ide')addRoot(roots,path.join(home,'.gemini','antigravity','skills'),'legacy-ide');
 pluginContainers.push({path:path.join(config,'plugins'),source:'plugin',boundary:config});
 const personalSkillManifest=path.join(config,'skills.json');
 return{roots,manifests,pluginContainers,pluginManifests,personalManifest:personalSkillManifest,repoRoot,levels,personalRoot};
}
function scanAll({host,home,workspace,cache}){
 const config=getRoots({host,home,workspace});
 const state={manifests:0,entries:0,excludes:[]},pluginState={manifests:0,entries:0,excludes:[]};
 const priority={'cli-only':0,'personal-workspace':1,'personal-plugin':1,workspace:2,'workspace-manifest':2,'workspace-plugin':2,global:3,'global-manifest':3,'user-agents':4,'legacy-ide':4,plugin:5};
 const rootCandidates=[],manifestCandidates=[],pluginCandidates=[],pluginManifestCandidates=[];
 const roots=[...config.roots].sort((a,b)=>(priority[a.source]??5)-(priority[b.source]??5));
 for(const root of roots){
  if(rootCandidates.length>=MAX_SKILL_CANDIDATES)break;
  const boundary=(root.source==='workspace'||root.source==='personal-workspace')?(config.repoRoot||root.path):path.parse(root.path).root;
  rootCandidates.push(...scanSkillRoot(root.path,root.source,boundary,cache,{plugin:root.plugin}).slice(0,MAX_SKILL_CANDIDATES-rootCandidates.length));
 }
 for(const manifest of config.manifests){
  if(manifestCandidates.length>=MAX_SKILL_CANDIDATES)break;
  const personal=config.personalRoot&&manifest.startsWith(config.personalRoot+path.sep),source=personal?'personal-workspace':'workspace-manifest';
  manifestCandidates.push(...discoverManifest(manifest,{kind:personal?'personal-workspace':'workspace',repoRoot:config.repoRoot,cache,state,boundary:config.repoRoot||path.parse(manifest).root,source}).slice(0,MAX_SKILL_CANDIDATES-manifestCandidates.length));
 }
 if(safeFile(config.personalManifest)&&manifestCandidates.length<MAX_SKILL_CANDIDATES)
  manifestCandidates.push(...discoverManifest(config.personalManifest,{kind:'personal',repoRoot:null,cache,state,boundary:home,source:'global-manifest'}).slice(0,MAX_SKILL_CANDIDATES-manifestCandidates.length));
 const pluginContainers=[...config.pluginContainers].sort((a,b)=>(priority[a.source]??5)-(priority[b.source]??5));
 for(const container of pluginContainers){
  if(pluginCandidates.length>=MAX_SKILL_CANDIDATES)break;
  pluginCandidates.push(...scanPluginContainer(container,cache,{limit:MAX_SKILL_CANDIDATES-pluginCandidates.length}));
 }
 for(const manifest of config.pluginManifests){
  if(pluginManifestCandidates.length>=MAX_SKILL_CANDIDATES)break;
  const personal=config.personalRoot&&manifest.startsWith(config.personalRoot+path.sep),source=personal?'personal-plugin':'workspace-plugin';
  pluginManifestCandidates.push(...discoverPluginManifest(manifest,{kind:personal?'personal-workspace':'workspace',repoRoot:config.repoRoot,cache, state:pluginState,boundary:config.repoRoot||path.parse(manifest).root,source}).slice(0,MAX_SKILL_CANDIDATES-pluginManifestCandidates.length));
 }
 const personalPluginManifest=path.join(home,'.gemini','config','plugins.json');
 if(safeFile(personalPluginManifest)&&pluginManifestCandidates.length<MAX_SKILL_CANDIDATES)
  pluginManifestCandidates.push(...discoverPluginManifest(personalPluginManifest,{kind:'personal',repoRoot:null,cache,state:pluginState,boundary:home,source:'plugin'}).slice(0,MAX_SKILL_CANDIDATES-pluginManifestCandidates.length));
 const excluded=new Set([...state.excludes]),excludedPlugins=new Set(pluginState.excludes);
 const candidates=[...rootCandidates,...manifestCandidates,...pluginCandidates,...pluginManifestCandidates],seen=new Set(),eligible=[];
 candidates.sort((a,b)=>(priority[a.source]??5)-(priority[b.source]??5));
 for(const skill of candidates){
  const key=skill.name.toLowerCase(),base=skill.name.split(':').at(-1);
  if(seen.has(key)||(skill.source!=='cli-only'&&(excluded.has(skill.name)||excluded.has(base)||excluded.has(skill.relativePath)))||(skill.plugin&&(excludedPlugins.has(skill.plugin)||excludedPlugins.has(skill.pluginFolder))))continue;
  seen.add(key);eligible.push(skill);
 }
 const result=eligible.slice(0,MAX_SKILLS);
 // Reserve one representative for each global plugin when the catalog is full.
 // Higher-priority workspace and personal Skills are never displaced.
 if(result.length===MAX_SKILLS){
  const representedPlugins=new Set(result.filter(skill=>skill.source==='plugin'&&skill.plugin).map(skill=>skill.plugin));
  for(const pluginCandidate of eligible.slice(MAX_SKILLS)){
   if(pluginCandidate.source!=='plugin'||!pluginCandidate.plugin||representedPlugins.has(pluginCandidate.plugin))continue;
   const replaceIndex=result.findLastIndex(skill=>skill.source==='global'||skill.source==='global-manifest');
   if(replaceIndex<0)break;
   result[replaceIndex]=pluginCandidate;
   representedPlugins.add(pluginCandidate.plugin);
  }
 }
 return{...config,skills:result,state:{...state,pluginManifests:pluginState.manifests}};
}
export function identifySkillFile({filePath,home=process.env.HOME||process.env.USERPROFILE||os.homedir(),workspace=null,host='ide'}={}){if(typeof filePath!=='string'||filePath.length>4096||!path.isAbsolute(filePath)||path.basename(filePath)!=='SKILL.md')return null;const homeRoot=path.resolve(home),cache=loadSkillMetadataCache(homeRoot);cache.hits=0;cache.misses=0;const catalog=scanAll({host:HOSTS.has(host)?host:'ide',home:homeRoot,workspace,cache}),target=path.resolve(filePath);saveSkillMetadataCache(cache,homeRoot);for(const skill of catalog.skills)if(skill.filePath===target)return{name:skill.name,source:skill.source};return null}
export function discoverSkills({host=null,home=process.env.HOME||process.env.USERPROFILE||os.homedir(),workspace=null,transcriptPath=null}={}){if(host!==null&&!HOSTS.has(host))throw new Error('host must be app, cli, or ide');const p=String(transcriptPath||'').replaceAll('\\','/').toLowerCase(),selected=HOSTS.has(host)?host:p.includes('/antigravity-cli/')?'cli':p.includes('/antigravity-ide/')?'ide':'ide',homeRoot=path.resolve(home),cache=loadSkillMetadataCache(homeRoot);cache.hits=0;cache.misses=0;const catalog=scanAll({host:selected,home:homeRoot,workspace,cache}),persisted=saveSkillMetadataCache(cache,homeRoot);return{host:selected,skills:catalog.skills.map(({relativePath,filePath,pluginFolder,...skill})=>skill),scanned_roots:catalog.roots.filter(x=>safeDir(x.path)).map(x=>({source:x.source,available:true})),manifest_count:catalog.state.manifests,cache:{hits:cache.hits,misses:cache.misses,entries:cache.entries.size,max_entries:MAX_CACHE_ENTRIES,persistent:cache.valid===true,persisted},limits:{max_skills:MAX_SKILLS,max_skill_bytes:MAX_SKILL_BYTES,max_manifest_bytes:MAX_MANIFEST_BYTES}}}
