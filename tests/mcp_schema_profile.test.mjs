import test from 'node:test';
import assert from 'node:assert/strict';
import {getListedTools,validateArgs,sanitizeSchemaForHost} from '../src/tools.mjs';

function collectKeys(value,out=new Set()){
 if(Array.isArray(value)){for(const item of value)collectKeys(item,out);return out;}
 if(value&&typeof value==='object')for(const [key,item] of Object.entries(value)){out.add(key);collectKeys(item,out);}
 return out;
}

test('minimal MCP schema profile strips only optional compatibility constraints',()=>{
 const standard=getListedTools({schemaProfile:'standard'});
 const minimal=getListedTools({schemaProfile:'minimal'});
 assert.equal(standard.length,4);
 assert.equal(minimal.length,4);
 for(let i=0;i<standard.length;i++){
  const full=standard[i].inputSchema,small=minimal[i].inputSchema;
  const keys=collectKeys(small),fullKeys=collectKeys(full);
  for(const key of ['type','properties','required','enum','items','oneOf','additionalProperties']){
   if(fullKeys.has(key))assert.ok(keys.has(key),'preserve '+key);
  }
  for(const key of ['minimum','maximum','maxLength','maxItems','default']){
   assert.equal(keys.has(key),false,'omit '+key);
  }
  for(const key of ['exclusiveMinimum','exclusiveMaximum','multipleOf','minLength','minItems','pattern']){
   if(fullKeys.has(key))assert.ok(keys.has(key),'retain unenforced '+key);
  }
  assert.equal(minimal[i].name,standard[i].name);
  assert.equal(minimal[i].description,standard[i].description);
 }
});

test('minimal profile does not weaken runtime argument validation',()=>{
 const context=getListedTools({schemaProfile:'minimal'}).find(x=>x.name==='pilah_context');
 assert.ok(context);
 assert.equal(context.inputSchema.properties.query.maxLength,undefined);
 assert.throws(()=>validateArgs('pilah_context',{workspace:'/tmp/project',query:'x'.repeat(161)}),/Value too long/);
 assert.throws(()=>validateArgs('pilah_context',{workspace:'/tmp/project',limit:41}),/Invalid integer/);
 assert.throws(()=>validateArgs('pilah_context',{workspace:'/tmp/project',action:'execute'}),/Invalid value/);
});

test('unknown schema profile safely retains the standard schema',()=>{
 assert.deepEqual(getListedTools({schemaProfile:'experimental'}),getListedTools({schemaProfile:'standard'}));
});

test('minimal projection preserves ordinary properties named like schema keywords',()=>{
 const schema={
  type:'object',
  properties:{
   default:{type:'string',maxLength:12},
   minimum:{type:'integer',minimum:1,maximum:9},
   nested:{type:'object',properties:{pattern:{type:'string',pattern:'^[a-z]+$'}}}
  }
 };
 const projected=sanitizeSchemaForHost(schema);
 assert.deepEqual(Object.keys(projected.properties),['default','minimum','nested']);
 assert.equal(projected.properties.default.type,'string');
 assert.equal(projected.properties.default.maxLength,undefined);
 assert.equal(projected.properties.minimum.minimum,undefined);
 assert.equal(projected.properties.nested.properties.pattern.pattern,'^[a-z]+
});
);
});
