import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {sha256, MAX_INDEX_FILES, MAX_SOURCE_BYTES,shouldIgnore,safeFile} from './security.mjs';
import {stripCommentsLex} from './tokens.mjs';

const langMap={'.js':'javascript','.mjs':'javascript','.cjs':'javascript','.jsx':'javascript','.ts':'typescript','.tsx':'typescript','.mts':'typescript','.cts':'typescript','.php':'php','.py':'python','.go':'go','.rs':'rust','.java':'java','.kt':'kotlin','.kts':'kotlin','.dart':'dart','.swift':'swift','.cs':'csharp','.gd':'gdscript','.c':'c','.h':'c','.cpp':'cpp','.hpp':'cpp','.cc':'cpp','.rb':'ruby','.ex':'elixir','.exs':'elixir','.vue':'vue','.svelte':'svelte','.html':'html','.css':'css','.scss':'scss','.sql':'sql','.json':'json','.yaml':'yaml','.yml':'yaml','.toml':'toml','.xml':'xml','.sh':'shell'};
const manifestName=/^(package\.json|composer\.json|pyproject\.toml|requirements[^/]*\.txt|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(?:\.kts)?|settings\.gradle(?:\.kts)?|pubspec\.yaml|project\.godot|CMakeLists\.txt|Makefile|[^/]+\.csproj|[^/]+\.sln|Package\.swift|Gemfile|mix\.exs)$/;
const textName=/\.(?:js|jsx|ts|tsx|mts|cts|mjs|cjs|php|py|go|rs|java|kt|kts|dart|swift|cs|gd|c|h|cpp|hpp|cc|rb|ex|exs|vue|svelte|html|css|scss|sql|json|yaml|yml|toml|xml|sh)$/i;
const testFile=/(?:^|\/)(?:tests?|specs?|__tests__)(?:\/|$)|(?:\.test\.|\.spec\.|_test\.|_spec\.|Test\.(?:java|kt|cs|php)$)/i;
export const detectLanguage=rel=>langMap[path.extname(rel).toLowerCase()]||(manifestName.test(path.basename(rel))?'config':'unknown');
export const isTestFile=rel=>testFile.test(rel);
// Generated PILAH reports are evidence, not application source. Restrict this
// exclusion to report directories AND recognized report shapes; ordinary JSON,
// including application configuration, must still affect the source revision.
export function isGeneratedPilahReport(rel,content){
  if(!/(^|\/)(?:reports?|test-results)\/[^/]+\.json$/i.test(String(rel||'').replaceAll('\\','/')))return false;
  try{
    const x=JSON.parse(String(content));
    if(!x||typeof x!=='object'||Array.isArray(x))return false;
    if(x.schema==='pilah-browser-evidence-v1'&&typeof x.source?.revision==='string')return true;
    if(typeof x.revision==='string'&&Array.isArray(x.claims)&&x.claims.length>0)return true;
    if(typeof x.revision==='string'&&x.evaluator&&Array.isArray(x.scenarios))return true;
    return x.format==='pilah-test-report-v1'&&Array.isArray(x.cases)&&x.completed===true;
  }catch{return false}
}

export function gitHead(root){const p=spawnSync('git',['rev-parse','HEAD'],{cwd:root,timeout:1500,encoding:'utf8',windowsHide:true});return p.status===0?p.stdout.trim():null}
export function gitChanges(root){
  // git status may execute a repository-configured fsmonitor hook unless explicitly disabled.
  // PILAH only inspects source; repository trust must never imply permission to run hooks.
  const p=spawnSync('git',['-c','core.fsmonitor=false','status','--porcelain=v1','-z','--untracked-files=normal'],{cwd:root,timeout:4000,encoding:'utf8',windowsHide:true});
  if(p.status!==0) return [];
  const parts=p.stdout.split('\0'),out=[];
  for(let i=0;i<parts.length;i++){
    const s=parts[i];
    if(!s||s.length<4)continue;
    const status=s.slice(0,2);
    const rel=s.slice(3);
    if(/[RC]/.test(status)) i++;
    if(rel && !shouldIgnore(rel))out.push(rel.replaceAll('\\','/'));
  }
  return [...new Set(out)].sort().slice(0,500);
}
// Hash moderately oversized first-party files without parsing them. Larger or
// unreadable sources make verification explicitly incomplete instead of stale-PASS.
function fingerprintOversizedSource(full,size){
 if(size>32*1024*1024)return null;
 const fd=fs.openSync(full,'r'),buffer=Buffer.allocUnsafe(65536),hash=crypto.createHash('sha256');
 try{
  let position=0;
  while(position<size){
   const n=fs.readSync(fd,buffer,0,Math.min(buffer.length,size-position),position);
   if(n<=0)return null;
   hash.update(buffer.subarray(0,n));position+=n;
  }
  if(fs.fstatSync(fd).size!==size)return null;
  return hash.digest('hex');
 }finally{fs.closeSync(fd)}
}

export function discover(root,{limit=MAX_INDEX_FILES,cachedFiles=null}={}){
  const paths=[],skip=[],skippedHashes=[],stack=[''];let scanned=0,totalBytes=0,integrityComplete=true,readFiles=0,readBytes=0,reusedFiles=0,oversizedHashedBytes=0;const now=Date.now();
  while(stack.length){const dir=stack.pop();let entries;try{entries=fs.readdirSync(path.join(root,dir),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))}catch{skip.push('unreadable_directory:'+dir);integrityComplete=false;continue}
    for(const ent of entries){const rel=(dir?dir+'/':'')+ent.name;
      if(shouldIgnore(rel)||ent.isSymbolicLink())continue;
      if(ent.isDirectory()){stack.push(rel);continue}
      if(!ent.isFile() || !(textName.test(rel)||manifestName.test(ent.name)))continue;
      scanned++;if(scanned>limit){skip.push('index_limit_exceeded');integrityComplete=false;stack.length=0;break}
      try{const full=safeFile(root,rel);const st=fs.statSync(full);if(st.size>MAX_SOURCE_BYTES){
          skip.push('large:'+rel);
          const digest=fingerprintOversizedSource(full,st.size);
          if(digest){skippedHashes.push(rel+':'+digest);oversizedHashedBytes+=st.size;}else integrityComplete=false;
          continue;
        }
        if(totalBytes+st.size>32*1024*1024){skip.push('index_byte_budget_exceeded');integrityComplete=false;stack.length=0;break}
        const cached=cachedFiles?.get(rel);
        if(cached && ent.name!=='package.json' && !/(^|\/)(?:reports?|test-results)\/[^/]+\.json$/i.test(rel) && cached.mtime_ms!=null && cached.mtime_ms===st.mtimeMs && cached.ctime_ms!=null && cached.ctime_ms===st.ctimeMs && cached.bytes===st.size && (now-st.mtimeMs)>1500){
          totalBytes+=st.size;reusedFiles++;
          paths.push({path:rel,hash:cached.hash,language:cached.language||detectLanguage(rel),bytes:st.size,mtime_ms:st.mtimeMs,ctime_ms:st.ctimeMs,text:null});
          continue;
        }
        const buf=fs.readFileSync(full);readFiles++;readBytes+=buf.length;totalBytes+=st.size;if(buf.includes(0)){skip.push('binary:'+rel);skippedHashes.push(rel+':'+sha256(buf));continue}
        if(isGeneratedPilahReport(rel,buf))continue;
        paths.push({path:rel,hash:sha256(buf),language:detectLanguage(rel),bytes:st.size,mtime_ms:st.mtimeMs,ctime_ms:st.ctimeMs,text:buf.toString('utf8')});
      }catch{skip.push('unreadable:'+rel);integrityComplete=false}
    }
  }
  paths.sort((a,b)=>a.path.localeCompare(b.path));return {files:paths,skipped:skip,skippedHashes,integrityComplete,scan_stats:{read_files:readFiles,read_bytes:readBytes,reused_files:reusedFiles,oversized_hashed_bytes:oversizedHashedBytes,scanned_candidates:scanned}};
}
function buildLineStarts(text){
  const starts=[0];
  for(let i=0;i<text.length;i++)if(text.charCodeAt(i)===10)starts.push(i+1);
  return starts;
}
function lineAt(starts,offset){
  let lo=0,hi=starts.length-1;
  while(lo<=hi){
    const mid=(lo+hi)>>>1;
    if(starts[mid]<=offset)lo=mid+1;else hi=mid-1;
  }
  return hi+1;
}
const symbolPatterns=[
 /\b(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\*?|class|interface|enum|type|trait|struct|mod)\s+([A-Za-z_$][\w$]*)/g,
 /\b(?:def|class)\s+([A-Za-z_][\w]*)/g,
 /\b(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:fn|struct|trait|enum)\s+([A-Za-z_][\w]*)/g,
 /\bfunc\s+(?:\([^)]+\)\s*)?([A-Za-z_][\w]*)\s*\(/g,
 /\btype\s+([A-Za-z_][\w]*)\s+(?:struct|interface)\b/g,
 /\b(?:public|private|protected|internal|open|override|static|final|suspend|async)?\s*(?:fun|func|class|interface|record|struct|enum|protocol)\s+([A-Za-z_][\w]*)/g
];
export function extractSymbols(text,ext='',cleanedInput=null){
  if(!text&&!cleanedInput)return [];
  const cleaned=cleanedInput??stripCommentsLex(text,ext,{preserveLines:true});
  const starts=buildLineStarts(cleaned);
  const results=[];
  for(const re of symbolPatterns){
    re.lastIndex=0;
    let m,count=0;
    while((m=re.exec(cleaned))!==null && count<60){
      results.push({name:m[1],line:lineAt(starts,m.index)});
      count++;
    }
  }
  return [...new Map(results.map(s=>[s.name+'@'+s.line,s])).values()].sort((a,b)=>a.line-b.line).slice(0,150);
}
function stripTrailingCommasJson(src){
  let out='',inStr=false,esc=false;
  for(let i=0;i<src.length;i++){
    const ch=src[i];
    if(inStr){
      out+=ch;
      if(esc)esc=false;
      else if(ch==='\\')esc=true;
      else if(ch==='"')inStr=false;
      continue;
    }
    if(ch==='"'){inStr=true;out+=ch;continue}
    if(ch===','){
      let j=i+1;
      while(j<src.length&&/\s/.test(src[j]))j++;
      if(src[j]==='}'||src[j]===']')continue;
    }
    out+=ch;
  }
  return out;
}
function parseJsonc(text){
  if(typeof text!=='string'||!text.trim())return null;
  try{return JSON.parse(text)}catch{}
  try{
    const stripped=stripTrailingCommasJson(stripCommentsLex(text,'.js',{preserveLines:false}));
    return JSON.parse(stripped);
  }catch{return null}
}
function barrelReExportsFrom(text,ext='',cleanedInput=null){
  if(!text&&!cleanedInput)return new Set();
  const cleaned=cleanedInput??stripCommentsLex(text,ext,{preserveLines:true});
  const out=new Set();
  const re=/\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^}]{0,1500}\})\s+from\s+['"]([^'"\n]+)['"]/g;
  let m;
  while((m=re.exec(cleaned))!==null&&out.size<80)out.add(m[1]);
  const cjsRe=/\b(?:module\.exports|exports(?:\.[A-Za-z_$][\w$]*)?)\s*=\s*require\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g;
  while((m=cjsRe.exec(cleaned))!==null&&out.size<80)out.add(m[1]);
  return out;
}
function dynamicImportsFrom(text,ext='',cleanedInput=null){
  if(!text&&!cleanedInput)return new Set();
  const cleaned=cleanedInput??stripCommentsLex(text,ext,{preserveLines:true});
  const out=new Set();
  const re=/\bimport\s*\(\s*(?:['"]([^'"\n]+)['"]|`([^`${\n]+)`)\s*[,)]/g;
  let m;
  while((m=re.exec(cleaned))!==null&&out.size<80){
    const spec=m[1]||m[2];
    if(spec)out.add(spec);
  }
  return out;
}
function importsFrom(text,language,ext='',cleanedInput=null){
  if(!text&&!cleanedInput)return [];
  const cleaned=cleanedInput??stripCommentsLex(text,ext,{preserveLines:true});
  let matches=[];
  const patterns=[
   /\b(?:import|export)\s+(?:type\s+)?(?:\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^}]{0,1500}\}|[A-Za-z_$][\w$]*(?:\s*,\s*(?:\*\s+as\s+[A-Za-z_$][\w$]*|\{[^}]{0,1500}\}))?)\s+from\s+['"]([^'"\n]+)['"]/g,
   /\bimport\s+['"]([^'"\n]+)['"]/g,
   /\b(?:require|import)\s*\(\s*(?:['"]([^'"\n]+)['"]|`([^`${\n]+)`)/g,
   /\b(?:include|include_once|require|require_once)\s*\(?\s*['"]([^'"\n]+)['"]/g,
   /\b(?:include|import|preload)\s*\(?\s*['"](res:\/\/[^'"\n]+)['"]/g,
   /\b(?:mod|use)\s+([A-Za-z_][\w:]*)/g,
   /#include\s+["<]([^">]+)[">]/g
  ];
  for(const re of patterns){let m;re.lastIndex=0;while((m=re.exec(cleaned))!==null && matches.length<120){const spec=m[1]||m[2];if(spec)matches.push(spec);}}
  if(language==='python'){
    const re=/^\s*from\s+(\.*[A-Za-z_][\w.]*)\s+import\s+/gm;let m;while((m=re.exec(cleaned))!==null)matches.push(m[1]);
    const direct=/^\s*import\s+([A-Za-z_][\w.]*)/gm;while((m=direct.exec(cleaned))!==null)matches.push(m[1]);
  }
  if(language==='php'){
    // Explicit, static imports only. Runtime container resolution and Laravel
    // facades are intentionally out of scope.
    const re=/^\s*use\s+(?!function\b|const\b)([A-Za-z_][\w\\]*)(?:\s+as\s+\w+)?\s*;/gm;
    let m;while((m=re.exec(cleaned))!==null && matches.length<120)matches.push(m[1]);
  }
  if(language==='php'){
    // Composer PSR-4 grouped class imports are explicit file relationships,
    // unlike runtime container bindings. Do not guess missing target classes.
    const grouped=/^\s*use\s+([A-Za-z_][\w\\]*\\)\s*\{([^{};\n]{1,1000})\}\s*;/gm;
    let group;
    while((group=grouped.exec(cleaned))!==null && matches.length<120){
      for(const item of group[2].split(',').slice(0,30)){
        const m=item.trim().match(/^([A-Za-z_][\w\\]*)(?:\s+as\s+[A-Za-z_]\w*)?$/);
        if(m)matches.push(group[1]+m[1]);
      }
    }
  }
  return [...new Set(matches)];
}
function extractExportTarget(entry,depth=0){
  if(depth>8)return null;
  if(typeof entry==='string')return entry;
  if(!entry||typeof entry!=='object'||Array.isArray(entry))return null;
  for(const key of ['source','import','default','require','types']){
    const found=extractExportTarget(entry[key],depth+1);
    if(found)return found;
  }
  return null;
}
function localConfigAliases(files){
  const php=[],js=[],jsExact=new Map(),pkgExact=new Map(),pkgSubpaths=[],pkgImports=[];
  const resolveDir=(folder,dir)=>{
    if(typeof dir!=='string'||dir.startsWith('/')||dir.includes('\\')||dir.split('/').includes('..'))return null;
    const combined=path.posix.normalize(path.posix.join(folder,dir));
    return combined==='..'||combined.startsWith('../')||combined.startsWith('/')?null:combined;
  };
  for(const f of files){
    if(!f.text)continue;
    const baseName=path.posix.basename(f.path);
    const isAliasFile=/(^|\/)(?:composer|tsconfig|jsconfig)\.json$/.test(f.path);
    const isPkgFile=baseName==='package.json';
    if(!isAliasFile&&!isPkgFile)continue;
    const data=isPkgFile?(()=>{try{return JSON.parse(f.text)}catch{return null}})():parseJsonc(f.text);
    if(!data||typeof data!=='object'||Array.isArray(data))continue;
    const folder=path.posix.dirname(f.path)==='.'?'':path.posix.dirname(f.path);
    if(baseName==='composer.json'){
      for(const mapping of [data?.autoload?.['psr-4'],data?.['autoload-dev']?.['psr-4']]){
        if(!mapping||typeof mapping!=='object'||Array.isArray(mapping))continue;
        for(const [prefix,dirs] of Object.entries(mapping).slice(0,100)){
          if(!prefix.endsWith('\\')||prefix.length>100)continue;
          for(const dir of (Array.isArray(dirs)?dirs:[dirs]).slice(0,8)){
            const target=resolveDir(folder,dir);
            if(target!==null)php.push({prefix,target});
          }
        }
      }
    }else if(isPkgFile){
      const pkgName=typeof data.name==='string'&&data.name.trim()&&data.name.length<=120?data.name.trim():null;
      if(pkgName&&folder){
        const entryCandidates=[];
        const rootExport=typeof data.exports==='string'?data.exports:extractExportTarget(data.exports?.['.']);
        for(const cand of [rootExport,data.source,data.module,data.main,'src/index','index']){
          const resolved=resolveDir(folder,cand);
          if(resolved!==null&&!entryCandidates.includes(resolved))entryCandidates.push(resolved);
        }
        if(entryCandidates.length)pkgExact.set(pkgName,entryCandidates);
        if(data.exports&&typeof data.exports==='object'&&!Array.isArray(data.exports)){
          for(const [subKey,subVal] of Object.entries(data.exports).slice(0,80)){
            if(subKey==='.'||!subKey.startsWith('./'))continue;
            const rawTarget=extractExportTarget(subVal);
            if(!rawTarget)continue;
            if(subKey.endsWith('/*')&&rawTarget.includes('*')){
              const subPrefix=pkgName+'/'+subKey.slice(2,-1);
              const targetPrefix=resolveDir(folder,rawTarget.slice(0,rawTarget.indexOf('*')));
              if(targetPrefix!==null)pkgSubpaths.push({prefix:subPrefix,target:targetPrefix});
            }else if(!subKey.includes('*')){
              const resolved=resolveDir(folder,rawTarget);
              if(resolved!==null){
                const exactKey=pkgName+'/'+subKey.slice(2);
                const prev=pkgExact.get(exactKey)||[];
                if(!prev.includes(resolved))pkgExact.set(exactKey,[...prev,resolved]);
              }
            }
          }
        }
        pkgSubpaths.push({prefix:pkgName+'/',target:folder,srcFallback:resolveDir(folder,'src')});
      }
      if(data.imports&&typeof data.imports==='object'&&!Array.isArray(data.imports)){
        for(const [impKey,impVal] of Object.entries(data.imports).slice(0,60)){
          if(!impKey.startsWith('#')||impKey.length>80)continue;
          const rawTarget=extractExportTarget(impVal);
          if(!rawTarget)continue;
          if(impKey.endsWith('/*')&&rawTarget.includes('*')){
            const targetPrefix=resolveDir(folder,rawTarget.slice(0,rawTarget.indexOf('*')));
            if(targetPrefix!==null)pkgImports.push({folder,prefix:impKey.slice(0,-1),target:targetPrefix,exact:false});
          }else if(!impKey.includes('*')){
            const resolved=resolveDir(folder,rawTarget);
            if(resolved!==null)pkgImports.push({folder,prefix:impKey,target:resolved,exact:true});
          }
        }
      }
    }else{
      const compiler=data?.compilerOptions;
      if(!compiler||typeof compiler!=='object'||Array.isArray(compiler))continue;
      const base=resolveDir(folder,typeof compiler.baseUrl==='string'?compiler.baseUrl:'.');
      if(base===null)continue;
      const entries=compiler.paths;
      if(!entries||typeof entries!=='object'||Array.isArray(entries))continue;
      for(const [prefix,targets] of Object.entries(entries).slice(0,100)){
        if(prefix.length>80||!Array.isArray(targets))continue;
        if(prefix.endsWith('/*')){
          for(const target of targets.slice(0,8)){
            if(typeof target!=='string'||!target.endsWith('/*'))continue;
            const dir=resolveDir(base,target.slice(0,-2));
            if(dir!==null)js.push({folder,prefix:prefix.slice(0,-1),target:dir});
          }
        }else if(!prefix.includes('*')){
          const resolvedList=[];
          for(const target of targets.slice(0,8)){
            if(typeof target!=='string'||target.includes('*'))continue;
            const dir=resolveDir(base,target);
            if(dir!==null)resolvedList.push(dir);
          }
          if(resolvedList.length){
            const prev=jsExact.get(prefix)||[];
            prev.push({folder,targets:resolvedList});
            jsExact.set(prefix,prev);
          }
        }
      }
    }
  }
  php.sort((a,b)=>b.prefix.length-a.prefix.length);
  js.sort((a,b)=>b.folder.length-a.folder.length||b.prefix.length-a.prefix.length);
  for(const list of jsExact.values())list.sort((a,b)=>b.folder.length-a.folder.length);
  pkgSubpaths.sort((a,b)=>b.prefix.length-a.prefix.length);
  pkgImports.sort((a,b)=>b.folder.length-a.folder.length||b.prefix.length-a.prefix.length);
  return {php,js,jsExact,pkgExact,pkgSubpaths,pkgImports};
}
function matchKnownTarget(imp,known,language){
  if(!imp||imp.startsWith('..')||imp.startsWith('/')||imp==='.')return null;
  const candidates=[imp];
  if(!known.has(imp)){
    if(imp.endsWith('.js'))candidates.push(imp.slice(0,-3)+'.ts',imp.slice(0,-3)+'.tsx',imp.slice(0,-3)+'.mts');
    else if(imp.endsWith('.jsx'))candidates.push(imp.slice(0,-4)+'.tsx');
    else if(imp.endsWith('.mjs'))candidates.push(imp.slice(0,-4)+'.mts');
    else if(imp.endsWith('.cjs'))candidates.push(imp.slice(0,-4)+'.cts');
  }
  if(language==='python' && !imp.startsWith('src/')){
    candidates.push('src/'+imp+'.py','src/'+imp+'/__init__.py');
  }
  candidates.push(
    ...['.ts','.tsx','.mts','.cts','.js','.jsx','.mjs','.cjs','.py','.php','.gd','.json','.vue','.svelte','.h','.hpp','.rs'].map(s=>imp+s),
    ...['index.ts','index.tsx','index.mts','index.js','index.mjs','__init__.py','mod.rs'].map(s=>imp+'/'+s)
  );
  return candidates.find(s=>known.has(s))||null;
}
function resolveImport(rel,imp,known,language,aliases){
  if(language==='python'){
    const dots=imp.match(/^\.+/);
    if(dots){
      let dir=path.posix.dirname(rel);
      for(let n=1;n<dots[0].length;n++)dir=path.posix.dirname(dir);
      const member=imp.slice(dots[0].length).replaceAll('.','/');
      imp=path.posix.normalize(path.posix.join(dir,member));
    }else imp=imp.replaceAll('.','/');
    return matchKnownTarget(imp,known,language);
  }
  if(language==='php' && imp.includes('\\')){
    let mapped=null;
    for(const rule of aliases.php){
      if(!imp.startsWith(rule.prefix))continue;
      const remainder=imp.slice(rule.prefix.length).replaceAll('\\','/');
      if(!remainder||remainder.split('/').some(x=>!x||x==='..'||x==='.'))continue;
      mapped=path.posix.join(rule.target,remainder+'.php');
      break;
    }
    return mapped?matchKnownTarget(mapped,known,language):null;
  }
  if(['javascript','typescript','vue','svelte'].includes(language)&&!imp.startsWith('.')&&!imp.startsWith('res://')){
    if(imp.startsWith('#')&&aliases.pkgImports?.length){
      for(const rule of aliases.pkgImports){
        if(rule.folder&&rel!==rule.folder&&!rel.startsWith(rule.folder+'/'))continue;
        if(rule.exact&&imp===rule.prefix){
          const hit=matchKnownTarget(rule.target,known,language);
          if(hit)return hit;
        }else if(!rule.exact&&imp.startsWith(rule.prefix)){
          const remainder=imp.slice(rule.prefix.length);
          if(!remainder||remainder.split('/').some(x=>!x||x==='..'||x==='.'))continue;
          const hit=matchKnownTarget(path.posix.join(rule.target,remainder),known,language);
          if(hit)return hit;
        }
      }
    }
    const exactTs=aliases.jsExact?.get(imp);
    if(exactTs){
      for(const entry of exactTs){
        if(entry.folder&&rel!==entry.folder&&!rel.startsWith(entry.folder+'/'))continue;
        for(const cand of entry.targets){
          const hit=matchKnownTarget(cand,known,language);
          if(hit)return hit;
        }
      }
    }
    for(const rule of aliases.js){
      if(rule.folder&&rel!==rule.folder&&!rel.startsWith(rule.folder+'/'))continue;
      if(!imp.startsWith(rule.prefix))continue;
      const remainder=imp.slice(rule.prefix.length);
      if(!remainder||remainder.split('/').some(x=>!x||x==='..'||x==='.'))continue;
      const hit=matchKnownTarget(path.posix.join(rule.target,remainder),known,language);
      if(hit)return hit;
    }
    const exactPkg=aliases.pkgExact?.get(imp);
    if(exactPkg){
      for(const cand of exactPkg){
        const hit=matchKnownTarget(cand,known,language);
        if(hit)return hit;
      }
    }
    for(const rule of aliases.pkgSubpaths||[]){
      if(!imp.startsWith(rule.prefix))continue;
      const remainder=imp.slice(rule.prefix.length);
      if(!remainder||remainder.split('/').some(x=>!x||x==='..'||x==='.'))continue;
      const directHit=matchKnownTarget(path.posix.join(rule.target,remainder),known,language);
      if(directHit)return directHit;
      if(rule.srcFallback){
        const srcHit=matchKnownTarget(path.posix.join(rule.srcFallback,remainder),known,language);
        if(srcHit)return srcHit;
      }
    }
    return null;
  }
  if(imp.startsWith('res://'))imp=imp.slice(6);
  else if(imp.startsWith('.'))imp=path.posix.normalize(path.posix.join(path.posix.dirname(rel),imp));
  else return null;
  return matchKnownTarget(imp,known,language);
}
function featureOf(rel){let n=path.basename(rel).replace(/\.(test|spec|unit|integration)\b/ig,'').replace(/(_test|_spec|Test)\b/g,'').replace(/\.[^.]+$/,'');return n.toLowerCase().replace(/(controller|service|component|handler|model|repository|screen|page|view|store|routes|route)$/,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'root'}
export const isAliasConfigPath=rel=>/(^|\/)(?:composer|tsconfig|jsconfig)\.json$/.test(String(rel||''));
export const isManifestPath=rel=>manifestName.test(path.basename(String(rel||'')));
export function extractFileGraphDelta(index,changedPaths){
  const changedSet=new Set(changedPaths);
  const files=index.files;
  const known=new Set(files.map(f=>f.path));
  const nonTestByFeature=new Map();
  for(const f of files){
    if(manifestName.test(path.basename(f.path))||isTestFile(f.path))continue;
    const feature=featureOf(f.path);
    if(!nonTestByFeature.has(feature))nonTestByFeature.set(feature,[]);
    nonTestByFeature.get(feature).push(f);
  }
  const configured=localConfigAliases(files);
  const nodes=[],edges=[],featIds=new Set();
  const addEdge=(from,to,kind,basis='source',state='observed',file=null)=>{const id=sha256(from+'|'+to+'|'+kind).slice(0,36);edges.push({id,from,to,kind,basis,state,file})};
  for(const f of files){
    if(!changedSet.has(f.path))continue;
    const fid='file:'+f.path;const isTest=isTestFile(f.path);
    nodes.push({id:fid,kind:isTest?'test':'file',label:f.path,path:f.path,basis:'source'});
    if(manifestName.test(path.basename(f.path)))continue;
    const feature=featureOf(f.path);const ftid='feature:'+feature;
    if(!featIds.has(ftid)){featIds.add(ftid);nodes.push({id:ftid,kind:'feature',label:feature,basis:'derived'})}
    addEdge(fid,ftid,'CONTRIBUTES_TO','filename-derived','derived',f.path);
    const ext=path.extname(f.path);
    const cleaned=f.text?stripCommentsLex(f.text,ext,{preserveLines:true}):'';
    for(const sym of extractSymbols(f.text,ext,cleaned)){const sid='symbol:'+f.path+':'+sym.name+':'+sym.line;nodes.push({id:sid,kind:'symbol',label:sym.name,path:f.path,line:sym.line,basis:'source'});addEdge(fid,sid,'DECLARES','source','observed',f.path)}
    const reExports=barrelReExportsFrom(f.text,ext,cleaned);
    const dynImports=dynamicImportsFrom(f.text,ext,cleaned);
    for(const imp of importsFrom(f.text,f.language,ext,cleaned)){const target=resolveImport(f.path,imp,known,f.language,configured);if(target)addEdge(fid,'file:'+target,'IMPORTS',reExports.has(imp)?'barrel-reexport':(dynImports.has(imp)?'dynamic-import':'static-import'),'observed',f.path)}
    if(isTest){
      const targets=nonTestByFeature.get(feature)||[];
      for(const target of targets.slice(0,12))addEdge(fid,'file:'+target.path,'MAY_TEST','naming-heuristic','derived',f.path);
    }
  }
  return {nodes,edges:[...new Map(edges.map(x=>[x.id,x])).values()]};
}
export function patchGraph(index,existingNodes,existingEdges,changedPaths){
  const changedSet=new Set(changedPaths);
  const files=index.files;
  const known=new Set(files.map(f=>f.path));
  const nonTestByFeature=new Map();
  for(const f of files){
    if(manifestName.test(path.basename(f.path))||isTestFile(f.path))continue;
    const feature=featureOf(f.path);
    if(!nonTestByFeature.has(feature))nonTestByFeature.set(feature,[]);
    nonTestByFeature.get(feature).push(f);
  }
  const configured=localConfigAliases(files);
  const nodes=[];
  for(const n of existingNodes){
    if(n.file_path&&changedSet.has(n.file_path))continue;
    nodes.push({id:n.id,kind:n.kind,label:n.label,path:n.file_path||undefined,line:n.line||undefined,basis:n.basis||'source'});
  }
  const edges=[];
  for(const e of existingEdges){
    if(e.source_file&&changedSet.has(e.source_file))continue;
    edges.push({id:e.id,from:e.source,to:e.target,kind:e.kind,basis:e.basis||'source',state:e.state||'observed',file:e.source_file||null});
  }
  const featIds=new Set(nodes.filter(n=>n.kind==='feature').map(n=>n.id));
  const addEdge=(from,to,kind,basis='source',state='observed',file=null)=>{const id=sha256(from+'|'+to+'|'+kind).slice(0,36);edges.push({id,from,to,kind,basis,state,file})};
  for(const f of files){
    if(!changedSet.has(f.path))continue;
    const fid='file:'+f.path;const isTest=isTestFile(f.path);
    nodes.push({id:fid,kind:isTest?'test':'file',label:f.path,path:f.path,basis:'source'});
    if(manifestName.test(path.basename(f.path)))continue;
    const feature=featureOf(f.path);const ftid='feature:'+feature;
    if(!featIds.has(ftid)){featIds.add(ftid);nodes.push({id:ftid,kind:'feature',label:feature,basis:'derived'})}
    addEdge(fid,ftid,'CONTRIBUTES_TO','filename-derived','derived',f.path);
    const ext=path.extname(f.path);
    const cleaned=f.text?stripCommentsLex(f.text,ext,{preserveLines:true}):'';
    for(const sym of extractSymbols(f.text,ext,cleaned)){const sid='symbol:'+f.path+':'+sym.name+':'+sym.line;nodes.push({id:sid,kind:'symbol',label:sym.name,path:f.path,line:sym.line,basis:'source'});addEdge(fid,sid,'DECLARES','source','observed',f.path)}
    const reExports=barrelReExportsFrom(f.text,ext,cleaned);
    const dynImports=dynamicImportsFrom(f.text,ext,cleaned);
    for(const imp of importsFrom(f.text,f.language,ext,cleaned)){const target=resolveImport(f.path,imp,known,f.language,configured);if(target)addEdge(fid,'file:'+target,'IMPORTS',reExports.has(imp)?'barrel-reexport':(dynImports.has(imp)?'dynamic-import':'static-import'),'observed',f.path)}
    if(isTest){
      const targets=nonTestByFeature.get(feature)||[];
      for(const target of targets.slice(0,12))addEdge(fid,'file:'+target.path,'MAY_TEST','naming-heuristic','derived',f.path);
    }
  }
  return {nodes,edges:[...new Map(edges.map(x=>[x.id,x])).values()]};
}
export function createGraph(index){
  let files=index.files,nodes=[],edges=[],byPath=new Map(files.map(f=>[f.path,f])),featIds=new Map();const known=new Set(byPath.keys());
  const nonTestByFeature=new Map(),configured=localConfigAliases(files);
  const addEdge=(from,to,kind,basis='source',state='observed',file=null)=>{const id=sha256(from+'|'+to+'|'+kind).slice(0,36);edges.push({id,from,to,kind,basis,state,file})};
  for(const f of files){const fid='file:'+f.path;const isTest=isTestFile(f.path);nodes.push({id:fid,kind:isTest?'test':'file',label:f.path,path:f.path,basis:'source'});
    if(manifestName.test(path.basename(f.path)))continue;
    const feature=featureOf(f.path);let ftid='feature:'+feature;
    if(!featIds.has(ftid)){featIds.set(ftid,true);nodes.push({id:ftid,kind:'feature',label:feature,basis:'derived'})}
    addEdge(fid,ftid,'CONTRIBUTES_TO','filename-derived','derived',f.path);
    if(!isTest){
      if(!nonTestByFeature.has(feature))nonTestByFeature.set(feature,[]);
      nonTestByFeature.get(feature).push(f);
    }
    const ext=path.extname(f.path);
    const cleaned=f.text?stripCommentsLex(f.text,ext,{preserveLines:true}):'';
    for(const sym of extractSymbols(f.text,ext,cleaned)){const sid='symbol:'+f.path+':'+sym.name+':'+sym.line;nodes.push({id:sid,kind:'symbol',label:sym.name,path:f.path,line:sym.line,basis:'source'});addEdge(fid,sid,'DECLARES','source','observed',f.path)}
    const reExports=barrelReExportsFrom(f.text,ext,cleaned);
    const dynImports=dynamicImportsFrom(f.text,ext,cleaned);
    for(const imp of importsFrom(f.text,f.language,ext,cleaned)){const target=resolveImport(f.path,imp,known,f.language,configured);if(target)addEdge(fid,'file:'+target,'IMPORTS',reExports.has(imp)?'barrel-reexport':(dynImports.has(imp)?'dynamic-import':'static-import'),'observed',f.path)}
  }
  for(const f of files){
    if(!isTestFile(f.path))continue;
    const targets=nonTestByFeature.get(featureOf(f.path))||[];
    for(const target of targets.slice(0,12))addEdge('file:'+f.path,'file:'+target.path,'MAY_TEST','naming-heuristic','derived',f.path);
  }
  return {nodes,edges:[...new Map(edges.map(x=>[x.id,x])).values()]};
}
const knownScripts=[
 {files:['package.json'],match:/"(?:test|lint|typecheck|check|build)"\s*:/,ecosystem:'node',runners:['npm run test','npm run lint','npm run build']},
 {files:['composer.json'],ecosystem:'php',runners:['vendor/bin/phpunit','vendor/bin/pest']},
 {files:['pyproject.toml','pytest.ini'],ecosystem:'python',runners:['python -m pytest']},
 {files:['go.mod'],ecosystem:'go',runners:['go test ./...']},
 {files:['Cargo.toml'],ecosystem:'rust',runners:['cargo test']},
 {files:['pubspec.yaml'],ecosystem:'dart',runners:['flutter test','dart test']},
 {files:['project.godot'],ecosystem:'godot',runners:['godot --headless --path . --quit']},
 {files:['pom.xml'],ecosystem:'java',runners:['mvn test']},
 {files:['build.gradle','build.gradle.kts'],ecosystem:'gradle',runners:['./gradlew test']},
 {files:['Package.swift'],ecosystem:'swift',runners:['swift test']},
 {files:['App.csproj','App.sln'],ecosystem:'dotnet',runners:['dotnet test']},
 {files:['CMakeLists.txt'],ecosystem:'cmake',runners:['ctest --output-on-failure']},
];
export function discoverTestCommands(index,root=null){const names=new Set(index.files.map(f=>path.basename(f.path)));const suggestions=[];
  for(const k of knownScripts){if(!k.files.some(x=>names.has(x)) && !(k.ecosystem==='dotnet' && [...names].some(n=>/\.(csproj|sln)$/.test(n))))continue;
    const cmds=(k.ecosystem==='node')?(()=>{try{const pkg=index.files.find(f=>f.path==='package.json');if(!pkg)return [];const raw=pkg.text??(root?fs.readFileSync(safeFile(root,'package.json'),'utf8'):null);if(!raw)return [];const parsed=JSON.parse(raw);return ['test','lint','typecheck','check','build'].filter(c=>typeof parsed.scripts?.[c]==='string').map(c=>'npm run '+c)}catch{return []}})():k.runners;
    suggestions.push({ecosystem:k.ecosystem,candidates:cmds,execution:'native-antigravity-only',confirmed:false});
  }
  const testFiles=index.files.filter(f=>isTestFile(f.path)).map(f=>f.path).slice(0,100);
  return {suggestions,testFiles,note:'Commands are candidates, not audited safe. Run only with Antigravity native permissions, after inspecting scripts.'};
}
// Bump whenever scanner/graph semantics change: a stable source revision alone
// must not reuse relation rows from a previous installed PILAH algorithm.
export const GRAPH_INDEX_VERSION='pilah-graph-v4';
export function snapshotOf(index){return sha256([GRAPH_INDEX_VERSION,...index.files.map(f=>f.path+':'+f.hash),...(index.skippedHashes||[]),index.integrityComplete===false?'source-integrity-incomplete':'source-integrity-complete'].sort().join('\n'))}
