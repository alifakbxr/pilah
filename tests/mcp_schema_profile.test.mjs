import test from 'node:test';
import assert from 'node:assert/strict';
import {getListedTools,validateArgs,sanitizeSchemaForHost} from '../src/tools.mjs';

test('minimal profile preserves tool surface and structural schema',()=>{
 const standard=getListedTools({schemaProfile:'standard'});
 const minimal=getListedTools({schemaProfile:'minimal'});
 assert.deepEqual(minimal.map(x=>x.name),standard.map(x=>x.name));
 assert.equal(minimal.length,4);
 const full=standard.find(x=>x.name==='pilah_context').inputSchema;
 const projected=minimal.find(x=>x.name==='pilah_context').inputSchema;
 assert.deepEqual(projected.required,full.required);
 assert.deepEqual(Object.keys(projected.properties),Object.keys(full.properties));
 assert.equal(projected.properties.workspace.maxLength,undefined);
 assert.equal(projected.properties.action.default,undefined);
 assert.deepEqual(projected.properties.action.enum,full.properties.action.enum);
});

test('minimal profile retains constraints not enforced by runtime validator',()=>{
 const schema={type:'object',properties:{value:{type:'string',pattern:'^[a-z]+$',minLength:2,maxLength:12},count:{type:'integer',exclusiveMinimum:0,multipleOf:2,minimum:1,maximum:9}}};
 const projected=sanitizeSchemaForHost(schema);
 assert.equal(projected.properties.value.pattern,'^[a-z]+$');
 assert.equal(projected.properties.value.minLength,2);
 assert.equal(projected.properties.value.maxLength,undefined);
 assert.equal(projected.properties.count.exclusiveMinimum,0);
 assert.equal(projected.properties.count.multipleOf,2);
 assert.equal(projected.properties.count.minimum,undefined);
 assert.equal(projected.properties.count.maximum,undefined);
});

test('keyword-like ordinary property names are preserved',()=>{
 const projected=sanitizeSchemaForHost({type:'object',properties:{
  default:{type:'string',maxLength:12},
  minimum:{type:'integer',minimum:1,maximum:9},
  nested:{type:'object',properties:{pattern:{type:'string',pattern:'^[a-z]+$'}}}
 }});
 assert.deepEqual(Object.keys(projected.properties),['default','minimum','nested']);
 assert.equal(projected.properties.default.type,'string');
 assert.equal(projected.properties.minimum.type,'integer');
 assert.equal(projected.properties.nested.properties.pattern.pattern,'^[a-z]+$');
});

test('unknown schema profile falls back to standard',()=>{
 assert.deepEqual(getListedTools({schemaProfile:'unknown'}),getListedTools({schemaProfile:'standard'}));
});

test('runtime validation remains strict in minimal advertised mode',()=>{
 assert.throws(()=>validateArgs('pilah_context',{workspace:'x'.repeat(1025)}),/Value too long/);
 assert.throws(()=>validateArgs('pilah_context',{workspace:'/tmp/project',action:'invalid-action'}),/Invalid value/);
});

test('standard schema compacts evidence string hints while runtime keeps full limits',()=>{
 const standard=getListedTools({schemaProfile:'standard'});
 const evidence=standard.find(x=>x.name==='pilah_evidence').inputSchema;
 assert.equal(evidence.properties.id.maxLength,undefined);
 assert.equal(evidence.properties.question.maxLength,undefined);
 const verify=standard.find(x=>x.name==='pilah_verify').inputSchema;
 assert.equal(verify.properties.criteria.items.oneOf[0].maxLength,undefined);
 assert.equal(standard.find(x=>x.name==='pilah_context').inputSchema.properties.workspace.maxLength,1024);
 assert.throws(()=>validateArgs('pilah_evidence',{workspace:'/tmp/project',operation:'side_questions',question:'x'.repeat(4001)}),/too long/i);
});

test('P1 progress log and reviewer role stay within the compact public schema and strict private validation',()=>{
 const standard=getListedTools({schemaProfile:'standard'});
 const evidence=standard.find(x=>x.name==='pilah_evidence').inputSchema;
 assert.deepEqual(evidence.properties.role.enum,['worker','reviewer']);
 assert.deepEqual(evidence.properties.progress_log.required,['done_so_far','still_broken','next_step','remember_next_time']);
 assert.equal(evidence.properties.progress_log.additionalProperties,false);
 assert.equal(evidence.properties.progress_log.properties.done_so_far.maxLength,undefined);
 assert.throws(()=>validateArgs('pilah_evidence',{workspace:'/tmp/project',operation:'task_handoff',role:'owner'}),/Invalid value/i);
 assert.throws(()=>validateArgs('pilah_evidence',{workspace:'/tmp/project',operation:'task_checkpoint',progress_log:{done_so_far:'ok',still_broken:'ok',next_step:'ok',remember_next_time:'ok',extra:'no'}}),/Unknown argument/i);
 assert.throws(()=>validateArgs('pilah_evidence',{workspace:'/tmp/project',operation:'task_checkpoint',progress_log:{done_so_far:'x'.repeat(241),still_broken:'ok',next_step:'ok',remember_next_time:'ok'}}),/too long/i);
 const bytes=Buffer.byteLength(JSON.stringify(standard),'utf8');
 assert.ok(bytes<=5900, 'standard tools/list must retain at least 300 bytes under the 6,200-byte gate');
});

test('structured task audit is fully checked by private validation while the public schema stays compact',()=>{
 const standard=getListedTools({schemaProfile:'standard'});
 const evidence=standard.find(x=>x.name==='pilah_evidence').inputSchema;
 assert.ok(evidence.properties.operation.enum.includes('audit'));
 assert.equal(evidence.properties.audit.type,'object');
 assert.equal(evidence.properties.audit.properties,undefined);
 const bytes=Buffer.byteLength(JSON.stringify(standard),'utf8');
 assert.ok(bytes<=5900,'standard tools/list must retain at least 300 bytes below the 6,200-byte gate: '+bytes);
 const base={workspace:'/tmp/project',operation:'audit',id:'task-1234567890',plan_id:'apl-12345678',
  audit:{task_version:2,checkpoint_sequence:3,source_revision:'a'.repeat(32),review_context_sha:'sha256:'+'b'.repeat(64),
   criteria:[{id:'criterion-a',status:'pass',evidence_refs:['ev-12345678']}] }};
 assert.doesNotThrow(()=>validateArgs('pilah_evidence',base));
 assert.throws(()=>validateArgs('pilah_evidence',{...base,audit:{...base.audit,unknown:'x'}}),/Unknown argument/i);
 assert.throws(()=>validateArgs('pilah_evidence',{...base,audit:{...base.audit,criteria:[{id:'criterion-a',status:'unsupported'}]}}),/Invalid value/i);
 assert.throws(()=>validateArgs('pilah_evidence',{...base,audit:{...base.audit,criteria:[{id:'criterion-a',status:'pass',note:'x'.repeat(241)}]}}),/too long/i);
 assert.throws(()=>validateArgs('pilah_evidence',{...base,audit:{...base.audit,criteria:Array.from({length:41},(_,i)=>({id:'c'+i,status:'pass'}))}}),/Invalid array/i);
});


test('task-bound acceptance plans expose a compact task_id while retaining strict private validation',()=>{
 const standard=getListedTools({schemaProfile:'standard'});
 const verify=standard.find(x=>x.name==='pilah_verify').inputSchema;
 const evidence=standard.find(x=>x.name==='pilah_evidence').inputSchema;
 assert.equal(verify.properties.task_id.type,'string');
 assert.equal(verify.properties.criteria.maxItems,undefined);
 assert.equal(verify.properties.changed.maxItems,undefined);
 assert.equal(evidence.properties.criteria.maxItems,40);
 assert.throws(()=>validateArgs('pilah_verify',{workspace:'/tmp/project',operation:'plan',task_id:'x'.repeat(65)}),/too long/i);
});
