#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {getHomeDir,legacyDataDirs,settingsPath,allowlistPath} from '../src/security.mjs';

const args=process.argv.slice(2);
const confirm=args.includes('--confirm-reset');
const unknown=args.filter(x=>x!=='--confirm-reset');
if(unknown.length){
  process.stderr.write('Usage: node scripts/reset-local.mjs [--confirm-reset]\n');
  process.exit(2);
}

const homeInput=path.resolve(getHomeDir());
const home=process.platform==='darwin'?fs.realpathSync.native(homeInput):homeInput;
const pluginInstall=path.join(home,'.gemini','config','plugins','pilah');
const backupParent=path.join(home,'.local','share','pilah-reset-backups');
const stamp=new Date().toISOString().replace(/[:.]/g,'-');
let backupRoot=path.join(backupParent,stamp);
for(let suffix=1;fs.existsSync(backupRoot);suffix++)backupRoot=path.join(backupParent,stamp+'-'+suffix);

const candidates=[];
function add(label,value,{explicit=false,always=false}={}){
  if(typeof value!=='string'||!value.trim())return;
  let target=path.resolve(value);
  try{
    const st=fs.lstatSync(target);
    if(process.platform==='darwin'&&!st.isSymbolicLink())target=fs.realpathSync.native(target);
  }catch{}
  if(target===home||target===path.parse(target).root||target===path.resolve(os.tmpdir()))return;
  const inside=(relative)=>relative===''||(!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative));
  if(inside(path.relative(target,backupParent))||inside(path.relative(backupParent,target)))return;
  const rel=path.relative(home,target);
  if(!explicit&&(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)))return;
  const installRel=path.relative(pluginInstall,target);
  if(installRel===''||(!installRel.startsWith('..'+path.sep)&&installRel!=='..'&&!path.isAbsolute(installRel)))return;
  if(candidates.some(x=>x.path===target))return;
  candidates.push({label,path:target,always});
}
function hasSymlinkParent(target){
  const root=path.parse(target).root;
  let cursor=root;
  for(const segment of path.dirname(target).slice(root.length).split(path.sep).filter(Boolean)){
    cursor=path.join(cursor,segment);
    try{
      const st=fs.lstatSync(cursor);
      if(st.isSymbolicLink()||!st.isDirectory())return true;
    }catch(error){if(error.code==='ENOENT')return false;return true}
  }
  return false;
}
function hasPilahMarker(target){
  try{
    const st=fs.lstatSync(target);
    if(st.isSymbolicLink())return false;
    if(st.isFile())return ['settings.json','allowed-workspaces.json'].includes(path.basename(target));
    if(!st.isDirectory())return false;
    const names=fs.readdirSync(target);
    return names.some(name=>/\.sqlite(?:-wal|-shm)?$/i.test(name))
      || ['active-session.json','skill-guidance-status.json','last-test-run.json','pending-tests'].some(name=>names.includes(name));
  }catch{return false}
}

add('PILAH user configuration',path.join(home,'.config','pilah'),{always:true});
add('legacy settings',settingsPath());
add('legacy workspace grants',allowlistPath());

// Reset every predecessor config file, not only the first legacy fallback
// returned by settingsPath()/allowlistPath(). Otherwise a later fallback can
// silently restore Always-On preferences or old workspace grants.
for(const [label,file] of [
  ['legacy A2A settings',path.join(home,'.config','a2a','settings.json')],
  ['legacy VerifyKit settings',path.join(home,'.config','verifykit','settings.json')],
  ['legacy A2A workspace grants',path.join(home,'.config','a2a','allowed-workspaces.json')],
  ['legacy VerifyKit workspace grants',path.join(home,'.config','verifykit','allowed-workspaces.json')],
])add(label,file);

if(process.env.PILAH_DATA_DIR?.trim())add('explicit PILAH_DATA_DIR',process.env.PILAH_DATA_DIR,{explicit:true});
if(process.env.PLUGIN_DATA?.trim()&&path.basename(path.resolve(process.env.PLUGIN_DATA)).toLowerCase()==='pilah')
  add('host-provided PILAH PLUGIN_DATA',process.env.PLUGIN_DATA,{explicit:true});

for(const dir of legacyDataDirs())add('legacy data directory',dir,{explicit:true});
try{
  const geminiRoot=path.join(home,'.gemini');
  for(const entry of fs.readdirSync(geminiRoot,{withFileTypes:true})){
    if(!entry.isDirectory()||!/^antigravity(?:-|$)/i.test(entry.name))continue;
    const candidate=path.join(geminiRoot,entry.name,'plugin_data','pilah');
    if(hasPilahMarker(candidate))add('Antigravity '+entry.name+' PILAH plugin data',candidate);
  }
}catch{}

const existing=[];
const skipped=[];
for(const item of candidates){
  let st;
  try{st=fs.lstatSync(item.path)}catch(error){if(error.code==='ENOENT')continue;skipped.push({label:item.label,reason:'unreadable'});continue}
  if(st.isSymbolicLink()||(!st.isDirectory()&&!st.isFile())||hasSymlinkParent(item.path)){
    skipped.push({label:item.label,reason:'unsafe_file_type_or_parent'});
    continue;
  }
  if(!item.always&&!hasPilahMarker(item.path))continue;
  existing.push({...item,type:st.isDirectory()?'directory':'file'});
}

// Prefer moving a containing PILAH directory once instead of moving its children.
existing.sort((a,b)=>a.path.length-b.path.length);
const selected=[];
for(const item of existing){
  const nested=selected.some(parent=>{
    const rel=path.relative(parent.path,item.path);
    return rel!==''&&rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel);
  });
  if(!nested)selected.push(item);
}

if(!confirm){
  process.stdout.write(JSON.stringify({
    status:'dry_run',
    action:'move_only_PILAH_owned_state_to_backup',
    backup_directory:backupRoot,
    targets:selected.map(({label,path,type})=>({label,path,type,action:'would_move'})),
    skipped,
    plugin_install_directory:pluginInstall,
    note:'No files were changed. Close Antigravity before confirming. The plugin installation directory, workspace source, Antigravity conversations, IDE trust state and unrelated plugin data are not removed.'
  },null,2)+'\n');
  process.exit(0);
}

if(!selected.length){
  process.stdout.write(JSON.stringify({status:'nothing_to_reset',skipped},null,2)+'\n');
  process.exit(0);
}

if(hasSymlinkParent(backupRoot))throw new Error('Refusing to use a backup directory behind a symlinked parent');
fs.mkdirSync(backupRoot,{recursive:true,mode:0o700});
const backupStat=fs.lstatSync(backupRoot);
if(backupStat.isSymbolicLink()||!backupStat.isDirectory())throw new Error('Unsafe PILAH backup directory');
try{fs.chmodSync(backupRoot,0o700)}catch{}
const moved=[];
try{
  for(let i=0;i<selected.length;i++){
    const item=selected[i];
    const destination=path.join(backupRoot,String(i+1).padStart(2,'0')+'-'+item.label.toLowerCase().replace(/[^a-z0-9]+/g,'-'));
    try{
      fs.renameSync(item.path,destination);
    }catch(error){
      if(error?.code!=='EXDEV')throw error;
      fs.cpSync(item.path,destination,{recursive:item.type==='directory',errorOnExist:true,force:false});
      fs.rmSync(item.path,{recursive:item.type==='directory',force:false});
    }
    moved.push({label:item.label,backup_path:destination});
  }
}catch(error){
  process.stderr.write(JSON.stringify({
    status:'partial_failure',
    error_code:String(error?.code||'unknown'),
    moved,
    backup_directory:backupRoot,
    note:'No remaining targets were touched after the first failed move. Restore moved entries from the backup directory if needed.'
  },null,2)+'\n');
  process.exit(1);
}

process.stdout.write(JSON.stringify({
  status:'completed',
  moved,
  backup_directory:backupRoot,
  plugin_install_directory:pluginInstall,
  next_steps:['Run agy plugin uninstall pilah','Reinstall the reviewed GitHub source','Validate the installed plugin and restart Antigravity'],
  note:'PILAH-owned state was moved out of active locations, not permanently destroyed. Workspace source, Antigravity conversations, IDE trust state and unrelated plugin data were preserved.'
},null,2)+'\n');
