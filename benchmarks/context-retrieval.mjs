#!/usr/bin/env node
// Deterministic retrieval-quality benchmark. Synthetic fixture only; it does
// not measure provider tokens, model reasoning, task success or live projects.
import {planContext} from '../src/context-planner.mjs';

const files=[
  {path:'src/billing/payment-service.ts',bytes:2400},
  {path:'src/billing/money.ts',bytes:900},
  {path:'src/api/checkout.ts',bytes:1800},
  {path:'src/data/database.ts',bytes:1600},
  {path:'tests/payment.test.ts',bytes:1200},
  {path:'src/admin/audit-log.ts',bytes:1400},
  {path:'docs/deployment.md',bytes:1000}
];
const nodes=[
  {id:'file:src/billing/payment-service.ts',kind:'file',label:'src/billing/payment-service.ts',file_path:'src/billing/payment-service.ts',basis:'source'},
  {id:'symbol:src/billing/payment-service.ts:reconcilePayment:24',kind:'symbol',label:'reconcilePayment',file_path:'src/billing/payment-service.ts',line:24,basis:'source'},
  {id:'file:src/billing/money.ts',kind:'file',label:'src/billing/money.ts',file_path:'src/billing/money.ts',basis:'source'},
  {id:'file:src/api/checkout.ts',kind:'file',label:'src/api/checkout.ts',file_path:'src/api/checkout.ts',basis:'source'},
  {id:'file:src/data/database.ts',kind:'file',label:'src/data/database.ts',file_path:'src/data/database.ts',basis:'source'},
  {id:'file:tests/payment.test.ts',kind:'test',label:'tests/payment.test.ts',file_path:'tests/payment.test.ts',basis:'source'},
  {id:'file:src/admin/audit-log.ts',kind:'file',label:'src/admin/audit-log.ts',file_path:'src/admin/audit-log.ts',basis:'source'},
  {id:'file:docs/deployment.md',kind:'file',label:'docs/deployment.md',file_path:'docs/deployment.md',basis:'source'}
];
const edges=[
  {source:'file:src/billing/payment-service.ts',target:'file:src/billing/money.ts',kind:'IMPORTS',basis:'static-import',state:'observed'},
  {source:'file:src/api/checkout.ts',target:'file:src/billing/payment-service.ts',kind:'IMPORTS',basis:'static-import',state:'observed'},
  {source:'file:src/billing/money.ts',target:'file:src/data/database.ts',kind:'IMPORTS',basis:'static-import',state:'observed'},
  {source:'file:tests/payment.test.ts',target:'file:src/billing/payment-service.ts',kind:'MAY_TEST',basis:'naming-heuristic',state:'derived'}
];
const store={all(sql){if(sql.includes('FROM files'))return files;if(sql.includes('FROM nodes'))return nodes;if(sql.includes('FROM edges'))return edges;throw Error('Unexpected query '+sql)}};
const cases=[
  {name:'payment reconciliation',task:'reconcile invoice payment totals and checkout',expected:['src/billing/payment-service.ts','src/billing/money.ts','src/api/checkout.ts','tests/payment.test.ts']},
  {name:'audit log',task:'admin audit log',expected:['src/admin/audit-log.ts']},
  {name:'deployment documentation',task:'deployment documentation',expected:['docs/deployment.md']}
];
const budget=Number(process.env.PILAH_CONTEXT_BUDGET||2500);
if(!Number.isSafeInteger(budget)||budget<250||budget>8000)throw Error('PILAH_CONTEXT_BUDGET must be an integer from 250 to 8000');
const results=cases.map(test=>{
 const result=planContext(store,'benchmark-workspace',{task:test.task,budgetTokens:budget});
 const ranked=result.selected_files.map(file=>file.path);
 const hits=ranked.filter(file=>test.expected.includes(file));
 const first=ranked.findIndex(file=>test.expected.includes(file));
 return {
  name:test.name,expected:test.expected.length,retrieved:ranked.length,relevant:hits.length,
  precision:Number((hits.length/Math.max(1,ranked.length)).toFixed(3)),
  recall:Number((hits.length/test.expected.length).toFixed(3)),
  reciprocal_rank:first<0?0:Number((1/(first+1)).toFixed(3)),
  estimated_tokens:result.context_budget.estimated_selected_tokens,
  budget_tokens:result.context_budget.requested_tokens,
  budget_adherent:result.context_budget.estimated_selected_tokens<=result.context_budget.requested_tokens,
  selected:ranked,deferred:result.deferred_files.map(file=>file.path)
 };
});
const mean=key=>Number((results.reduce((sum,row)=>sum+row[key],0)/results.length).toFixed(3));
const report={
 schema:'pilah-context-retrieval-benchmark-v1',
 benchmark:'deterministic-synthetic-retrieval',
 budget_tokens:budget,
 cases:results,
 aggregate:{mean_precision:mean('precision'),mean_recall:mean('recall'),mean_reciprocal_rank:mean('reciprocal_rank'),all_budgets_adherent:results.every(row=>row.budget_adherent)},
 limitations:['Synthetic fixture only; not representative of every repository.','Lexical and static graph retrieval; no semantic embedding or compiler-resolved call graph.','Estimated source-window tokens are heuristic and are not provider usage.','Does not measure model quality, task completion or live Antigravity behavior.']
};
process.stdout.write(JSON.stringify(report,null,2)+'\\n');
if(!report.aggregate.all_budgets_adherent)process.exitCode=1;
