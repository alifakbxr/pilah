import test from 'node:test';
import assert from 'node:assert/strict';
import {planContext} from '../src/context-planner.mjs';

function fixtureStore() {
  const files = [
    {path:'src/billing/payment-service.ts',bytes:2400},
    {path:'src/billing/money.ts',bytes:900},
    {path:'src/api/checkout.ts',bytes:1800},
    {path:'src/data/database.ts',bytes:1600},
    {path:'tests/payment.test.ts',bytes:1200}
  ];
  const nodes = [
    {id:'file:src/billing/payment-service.ts',kind:'file',label:'src/billing/payment-service.ts',file_path:'src/billing/payment-service.ts',basis:'source'},
    {id:'symbol:src/billing/payment-service.ts:reconcilePayment:24',kind:'symbol',label:'reconcilePayment',file_path:'src/billing/payment-service.ts',line:24,basis:'source'},
    {id:'file:src/billing/money.ts',kind:'file',label:'src/billing/money.ts',file_path:'src/billing/money.ts',basis:'source'},
    {id:'file:src/api/checkout.ts',kind:'file',label:'src/api/checkout.ts',file_path:'src/api/checkout.ts',basis:'source'},
    {id:'file:src/data/database.ts',kind:'file',label:'src/data/database.ts',file_path:'src/data/database.ts',basis:'source'},
    {id:'file:tests/payment.test.ts',kind:'test',label:'tests/payment.test.ts',file_path:'tests/payment.test.ts',basis:'source'}
  ];
  const edges = [
    {source:'file:src/billing/payment-service.ts',target:'file:src/billing/money.ts',kind:'IMPORTS',basis:'static-import',state:'observed'},
    {source:'file:src/api/checkout.ts',target:'file:src/billing/payment-service.ts',kind:'IMPORTS',basis:'static-import',state:'observed'},
    {source:'file:src/billing/money.ts',target:'file:src/data/database.ts',kind:'IMPORTS',basis:'static-import',state:'observed'},
    {source:'file:tests/payment.test.ts',target:'file:src/billing/payment-service.ts',kind:'MAY_TEST',basis:'naming-heuristic',state:'derived'}
  ];
  return {
    all(sql) {
      if (sql.includes('FROM files')) return files;
      if (sql.includes('FROM nodes')) return nodes;
      if (sql.includes('FROM edges')) return edges;
      throw new Error('Unexpected query: '+sql);
    }
  };
}

test('context plan ranks matching symbols and direct graph neighbors with explained evidence',()=>{
  const result=planContext(fixtureStore(),'workspace-1',{
    task:'reconcile invoice payment totals and checkout',
    budgetTokens:5000
  });
  assert.equal(result.action,'plan');
  assert.equal(result.status,'planned');
  const paths=result.selected_files.map(x=>x.path);
  assert.ok(paths.includes('src/billing/payment-service.ts'));
  assert.ok(paths.includes('src/billing/money.ts'));
  assert.ok(paths.includes('src/api/checkout.ts'));
  assert.ok(paths.includes('tests/payment.test.ts'));
  assert.ok(!paths.includes('src/data/database.ts'),'planner must not expand transitively from a neighbor');
  const payment=result.selected_files.find(x=>x.path==='src/billing/payment-service.ts');
  assert.ok(payment.symbols.some(x=>x.name==='reconcilePayment'));
  assert.ok(payment.read_guidance.some(x=>x.start_line===12&&x.end_line===36));
  assert.ok(result.graph_evidence.some(x=>x.basis==='static-import'&&x.state==='observed'));
  assert.ok(result.graph_evidence.some(x=>x.kind==='MAY_TEST'&&x.state==='derived'));
  assert.ok(result.selected_files.some(file=>file.reasons.includes('dependency_page_rank')));
  assert.ok(result.uncertainty.some(x=>x.includes('not compiler-resolved')));
});

test('context plan enforces context budget and exposes deferred files',()=>{
  const result=planContext(fixtureStore(),'workspace-1',{
    task:'payment checkout reconcile',
    budgetTokens:250
  });
  assert.ok(result.selected_files.length<=1);
  assert.ok(result.deferred_files.length>0);
  assert.ok(result.context_budget.estimated_selected_tokens<=250);
  assert.ok(['budget_exhausted','planned'].includes(result.status));
  assert.ok(result.context_budget.estimated_selected_tokens<=result.context_budget.requested_tokens);
  assert.equal(result.context_budget.estimate_basis.includes('not tokenizer output'),true);
});

test('retrieval evaluation measures precision, recall and reciprocal rank within budget',()=>{
 const expected=['src/billing/payment-service.ts','src/billing/money.ts','src/api/checkout.ts','tests/payment.test.ts'];
 const result=planContext(fixtureStore(),'workspace-1',{task:'reconcile invoice payment totals and checkout',budgetTokens:5000});
 const ranked=result.selected_files.map(file=>file.path);
 const relevant=ranked.filter(file=>expected.includes(file));
 const precision=relevant.length/Math.max(1,ranked.length);
 const recall=relevant.length/expected.length;
 const firstRelevant=ranked.findIndex(file=>expected.includes(file));
 const reciprocalRank=firstRelevant<0?0:1/(firstRelevant+1);
 assert.ok(precision>=0.75,'precision='+precision+' ranked='+ranked.join(','));
 assert.equal(recall,1);
 assert.equal(reciprocalRank,1);
 assert.ok(result.context_budget.estimated_selected_tokens<=result.context_budget.requested_tokens);
});

test('context plan validates task, budget and relative seed paths',()=>{
  assert.throws(()=>planContext(fixtureStore(),'workspace-1',{task:'   '}),/non-empty/);
  assert.throws(()=>planContext(fixtureStore(),'workspace-1',{task:'payment',budgetTokens:100}),/250 to 8000/);
  assert.throws(()=>planContext(fixtureStore(),'workspace-1',{task:'payment',seedFiles:['../outside']}),/safe relative paths/);
  assert.throws(()=>planContext(fixtureStore(),'workspace-1',{task:'payment',seedFiles:['/etc/passwd']}),/safe relative paths/);
});
