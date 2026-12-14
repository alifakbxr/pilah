import { STATUS_APP_URI } from './mcp-status-app.mjs';

const string={type:'string',maxLength:240};
const identifier={type:'string',maxLength:160};
const ws={type:'string',maxLength:1024};
const paths={type:'array',items:{type:'string',maxLength:500},maxItems:200};

const BASE_SPECS = [
  {
    name:'context',
    description:'Code graph context',
    inputSchema:{
      type:'object',
      additionalProperties:false,
      required:['workspace'],
      properties:{
        workspace:ws,
        action:{type:'string',enum:['inspect','query','batch_query','instructions','plan','assemble','slices','freshness','tokens','skeleton','orchestration','compact_continuity'],default:'inspect'},
        task:{type:'object',additionalProperties:false,properties:{tier:{type:'string',enum:['free','pro','ultra','paid-other','unknown']},available_commands:{type:'array',items:{type:'string',enum:['/swarm','/teamwork','/boost','@subagent']},maxItems:4},workstreams:{type:'array',items:{type:'string',maxLength:120},maxItems:30},dependencies:{type:'string',enum:['low','high','unknown']},milestones:{type:'integer',minimum:0,maximum:100},long_horizon:{type:'boolean'},hard_reasoning:{type:'boolean'},file_ownership:{type:'string',enum:['independent','shared','unknown']}}},
        query:{type:'string',maxLength:4000},
        queries:{type:'array',items:{type:'string',maxLength:160},maxItems:6},
        limit:{type:'integer',minimum:1,maximum:40},
        budget_tokens:{type:'integer',minimum:250,maximum:8000,},
        history_scope:{type:'string',enum:['current','all'],},
        history_limit:{type:'integer',minimum:1,maximum:10,},
        file:{type:'string',maxLength:500,},
        files:{type:'array',items:{type:'string',maxLength:500},maxItems:20,}
      }
    }
  },
  {
    name:'impact',
    description:'Cross-file impact',
    inputSchema:{type:'object',additionalProperties:false,required:['workspace'],properties:{
      workspace:ws,changed:paths,depth:{type:'integer',minimum:1,maximum:4},summary:{type:'boolean'},
      cursor:{type:'string',maxLength:96},
    }}
  },
  {
    name:'verify',
    description:'Verify evidence',
    inputSchema:{type:'object',additionalProperties:false,required:['workspace','operation'],properties:{workspace:ws,operation:{type:'string',enum:['plan','review','assess','verify_handoff','assess_release','assess_semantic','assess_browser']},changed:paths,worker_name:{type:'string',maxLength:128,},artifact:{type:'string',maxLength:500,},allow_stale:{type:'boolean',description:'stale reports never pass'},persist_plan:{type:'boolean'},plan_id:{type:'string',maxLength:120,},task_id:{type:'string',maxLength:64},criteria:{type:'array',maxItems:40,items:{oneOf:[string,{type:'object',additionalProperties:false,required:['id'],properties:{id:{type:'string',maxLength:160},description:{type:'string',maxLength:160},given:{type:'string',maxLength:200},when:{type:'string',maxLength:200},then:{type:'string',maxLength:200},evidence_type:{type:'string',enum:['build','unit','integration','browser','visual','hardware','security','independent']},viewport:{type:'string',maxLength:160},ui_state:{type:'string',maxLength:160},reference:{type:'string',maxLength:160},negative:{type:'boolean'},source_revision:{type:'string',maxLength:160},artifact:{type:'string',maxLength:500},test_name:{type:'string',maxLength:160,description:'Exact test name.'},blocked:{type:'boolean'},reason:{type:'string',maxLength:240}}}]}}}}
  },
  {
    name:'evidence',
    description:'Task checkpoints',
    inputSchema:{
      type:'object',
      additionalProperties:false,
      required:['workspace','operation'],
      properties:{
        workspace:ws,
        operation:{type:'string',enum:['task_start','task_checkpoint','task_status','task_handoff','audit','task_context_capture','task_context_restore','task_loop_check','list','runs','incidents','record_incident','add_hypothesis','assess_hypothesis','hypotheses','delete_incident','side_questions','record_side_question','artifact_versions','artifact_diff','snapshot_artifact','save_checkpoint','model_recovery','tool_recovery']},
        id:identifier,
        limit:{type:'integer',minimum:1,maximum:50},
        title:{type:'string',maxLength:240},
        root_cause:{type:'string',maxLength:1400},
        paths,
        criteria:{type:'array',items:string,maxItems:40},
        evidence_ids:{type:'array',items:identifier,maxItems:20},
        hypothesis:{type:'string',maxLength:1000},
        experiment:{type:'string',maxLength:1000},
        incident_id:identifier,
        persist_rca:{type:'boolean'},
        confirm_deletion:{type:'boolean'},
        hypothesis_id:{type:'string',maxLength:128,},
        parent_hypothesis_id:{type:'string',maxLength:128,},
        predicted_observation:{type:'string',maxLength:300,},
        disconfirming_test:{type:'string',maxLength:300,},
        expected_criterion_id:{type:'string',maxLength:160,description:'Named test; not causal proof.'},
        plan_id:{type:'string',maxLength:120,},
        experiment_outcome:{type:'string',enum:['supports','refutes','inconclusive'],description:'Agent report, not proof.'},
        observation:{type:'string',maxLength:400,},
        conversation_id:{type:'string',maxLength:128},
        parent_conversation_id:{type:'string',maxLength:128},
        role:{type:'string',enum:['worker','reviewer']},
        progress_log:{type:'object',additionalProperties:false,required:['done_so_far','still_broken','next_step','remember_next_time'],properties:{done_so_far:{type:'string',maxLength:240},still_broken:{type:'string',maxLength:240},next_step:{type:'string',maxLength:240},remember_next_time:{type:'string',maxLength:240}}},
        audit:{type:'object',description:'Structured Checker report bound to a persisted plan and current review packet.',additionalProperties:false,required:['task_version','checkpoint_sequence','source_revision','review_context_sha','criteria'],properties:{
          task_version:{type:'integer',minimum:1},checkpoint_sequence:{type:'integer',minimum:1},
          source_revision:{type:'string',maxLength:64},review_context_sha:{type:'string',maxLength:71},
          criteria:{type:'array',maxItems:40,items:{type:'object',additionalProperties:false,required:['id','status'],properties:{
            id:{type:'string',maxLength:160},status:{type:'string',enum:['pass','fail','inconclusive']},
            evidence_refs:{type:'array',maxItems:8,items:{type:'string',maxLength:100}},note:{type:'string',maxLength:240}
          }}},
          findings:{type:'array',maxItems:3,items:{type:'object',additionalProperties:false,required:['criterion_id','severity','path','line','failure_mechanism','impact'],properties:{
            criterion_id:{type:'string',maxLength:160},severity:{type:'string',enum:['critical','high','medium','low']},
            path:{type:'string',maxLength:500},line:{type:'integer',minimum:1},symbol:{type:'string',maxLength:160},
            failure_mechanism:{type:'string',maxLength:240},impact:{type:'string',maxLength:240},
            evidence_refs:{type:'array',maxItems:8,items:{type:'string',maxLength:100}}
          }}},
          manual_checks:{type:'array',maxItems:8,items:{type:'string',maxLength:240}},
          surgical_scope:{type:'object',additionalProperties:false,properties:{
            files:{type:'array',maxItems:20,items:{type:'string',maxLength:500}},
            symbols:{type:'array',maxItems:20,items:{type:'string',maxLength:160}}
          }}
        }},
        question:{type:'string',maxLength:4000},
        summary:{type:'string',maxLength:4000},
        status:{type:'string',maxLength:40},
        task_summary:{type:'string',maxLength:500,},
        completed:{type:'array',maxItems:8,items:{type:'string',maxLength:200},},
        next_steps:{type:'array',maxItems:8,items:{type:'string',maxLength:200},},
        decisions:{type:'array',maxItems:8,items:{type:'string',maxLength:200},},
        pending_tests:{type:'array',maxItems:8,items:{type:'string',maxLength:200},},
        tool_family:{type:'string',enum:['mcp','browser','filesystem','terminal','other']},
        error_hint:{type:'string',maxLength:400,},
        error_class:{type:'string',enum:['invalid_arguments','context_lost','timeout','permission_denied','missing_file','edit_conflict','unknown']},
        retry_count:{type:'integer',minimum:0,maximum:20},
        artifact_name:{type:'string',maxLength:240},
        artifact_path:{type:'string',maxLength:500},
        v1:{type:'integer',minimum:0},
        v2:{type:'integer',minimum:1}
      }
    }
  }
];

const VALIDATION_TOOLS = BASE_SPECS.map(s => ({name: `pilah_${s.name}`, description: s.description, inputSchema: s.inputSchema}));

// Keep public verify/evidence/context schemas compact while preserving every
// server-side constraint. Redundant maxLength and field-description hints are
// omitted from advertised schemas; private validation remains full.
function omitPublicHints(schema, parentKey='', toolName='') {
  if (parentKey==='audit') return {type:'object'};
  if (Array.isArray(schema)) return schema.map(item=>omitPublicHints(item,parentKey,toolName));
  if (!schema || typeof schema !== 'object') return schema;
  return Object.fromEntries(Object.entries(schema)
    .filter(([key]) => {
      if (key === 'maxLength') {
        if (toolName === 'pilah_context' && parentKey === 'workspace') return true;
        return false;
      }
      if (key === 'maxItems' && toolName === 'pilah_verify' && ['criteria','changed'].includes(parentKey)) return false;
      if (key === 'description' && parentKey !== 'allow_stale') return false;
      return true;
    })
    .map(([key,value]) => [key,omitPublicHints(value,key,toolName)]));
}
export const TOOLS = VALIDATION_TOOLS.map(tool => ({
  ...tool,
  inputSchema: omitPublicHints(tool.inputSchema, '', tool.name)
}));
export const TOOL_NAMES = new Set(TOOLS.map(x=>x.name));

// The minimal profile is an opt-in host-compatibility projection. Only schema
// keywords that validateValue() independently enforces may be omitted, plus
// the non-validating "default" annotation. All other constraints stay visible.
const MINIMAL_SCHEMA_OMIT = new Set(['maxLength','minimum','maximum','maxItems','default']);
const SCHEMA_MAP_KEYS = new Set(['properties','patternProperties','$defs','definitions','dependentSchemas']);
const SCHEMA_ARRAY_KEYS = new Set(['oneOf','anyOf','allOf','prefixItems']);
const SCHEMA_SINGLE_KEYS = new Set([
  'items','additionalProperties','not','if','then','else','contains',
  'propertyNames','unevaluatedProperties','unevaluatedItems'
]);
export function sanitizeSchemaForHost(schema) {
  if (Array.isArray(schema)) return schema.map(sanitizeSchemaForHost);
  if (!schema || typeof schema !== 'object') return schema;
  const out = {};
  for (const [key,value] of Object.entries(schema)) {
    if (MINIMAL_SCHEMA_OMIT.has(key)) continue;
    if (SCHEMA_MAP_KEYS.has(key) && value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = Object.fromEntries(Object.entries(value).map(([name,child])=>[name,sanitizeSchemaForHost(child)]));
    } else if (SCHEMA_ARRAY_KEYS.has(key) && Array.isArray(value)) {
      out[key] = value.map(sanitizeSchemaForHost);
    } else if (SCHEMA_SINGLE_KEYS.has(key)) {
      out[key] = sanitizeSchemaForHost(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}
export function getListedTools({schemaProfile=process.env.PILAH_MCP_SCHEMA_PROFILE}={}) {
  return TOOLS.map(tool => ({
    ...tool,
    ...(schemaProfile === 'minimal' ? { inputSchema: sanitizeSchemaForHost(tool.inputSchema) } : {}),
    ...(tool.name === 'pilah_context' ? { _meta: { ...(tool._meta || {}), ui: { resourceUri: STATUS_APP_URI } } } : {}),
  }));
}

function validateValue(spec, value, key) {
  if (!spec || typeof spec !== 'object') return;
  if (Array.isArray(spec.oneOf)) {
    let matched = false;
    for (const sub of spec.oneOf) {
      try { validateValue(sub, value, key); matched = true; break; } catch {}
    }
    if (!matched) throw new Error('Invalid item: ' + key);
    return;
  }
  const kind = spec.type;
  if (kind === 'string') {
    if (typeof value !== 'string') throw new Error('Invalid type: ' + key);
    if (spec.enum && !spec.enum.includes(value)) throw new Error('Invalid value: ' + key);
    if (spec.maxLength && value.length > spec.maxLength) throw new Error('Value too long: ' + key);
    return;
  }
  if (kind === 'integer') {
    if (!Number.isInteger(value) || (spec.minimum !== undefined && value < spec.minimum) || (spec.maximum !== undefined && value > spec.maximum)) {
      throw new Error('Invalid integer: ' + key);
    }
    return;
  }
  if (kind === 'boolean') {
    if (typeof value !== 'boolean') throw new Error('Invalid boolean: ' + key);
    return;
  }
  if (kind === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid object: ' + key);
    const props = spec.properties || {};
    if (spec.additionalProperties === false) {
      for (const k of Object.keys(value)) {
        if (!Object.hasOwn(props,k)) throw new Error('Unknown argument: ' + key + '.' + k);
      }
    }
    for (const req of spec.required || []) {
      if (value[req] === undefined) throw new Error('Missing ' + key + '.' + req);
    }
    for (const [k, v] of Object.entries(value)) {
      if (Object.hasOwn(props,k)) validateValue(props[k], v, key + '.' + k);
    }
    return;
  }
  if (kind === 'array') {
    if (!Array.isArray(value) || (spec.maxItems !== undefined && value.length > spec.maxItems)) {
      throw new Error('Invalid array: ' + key);
    }
    if (spec.items) {
      for (let i = 0; i < value.length; i++) {
        validateValue(spec.items, value[i], `${key}[${i}]`);
      }
    }
  }
}

export function validateArgs(name,args){
  const tool=VALIDATION_TOOLS.find(t=>t.name===name);if(!tool)throw new Error('Unknown tool');
  if(!args||typeof args!=='object'||Array.isArray(args))throw new Error('Arguments must be an object');
  const props=tool.inputSchema.properties;
  for(const key of Object.keys(args))if(!Object.hasOwn(props,key))throw new Error('Unknown argument: '+key);
  for(const key of tool.inputSchema.required||[])if(args[key]===undefined)throw new Error('Missing '+key);
  for(const [key,value] of Object.entries(args)){
    validateValue(props[key], value, key);
  }
}
