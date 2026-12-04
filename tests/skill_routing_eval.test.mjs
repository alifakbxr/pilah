import test from 'node:test';
import assert from 'node:assert/strict';
import {rankSkills} from '../src/skill-ranking.mjs';

const skills=[
 {name:'laravel-api',description:'Laravel PHP REST API controllers request validation authorization middleware backend endpoints'},
 {name:'vue-ui',description:'Vue JavaScript frontend components reactive state composables user interface interactions'},
 {name:'database-migrations',description:'SQL PostgreSQL MySQL schema design database migrations indexes constraints data models'},
 {name:'documentation',description:'Write a README and API reference documentation for developers'},
 {name:'browser-testing',description:'Playwright browser automation end-to-end tests user journeys assertions selectors screenshots'},
 {name:'security-review',description:'Security audit threat modeling authentication authorization secrets vulnerabilities dependency review'},
 {name:'python-data',description:'Python scripts data processing pandas ETL parsing analytics pipelines'},
 {name:'ci-automation',description:'GitHub Actions continuous integration CI workflows automation build test release pipelines'}
];
const positive=[
 ['Implement a Laravel API endpoint with request validation and authorization middleware','laravel-api'],
 ['Build Vue reactive components and composables for frontend interactions','vue-ui'],
 ['Create PostgreSQL schema migrations with indexes and constraints','database-migrations'],
 ['Write a developer README and API reference documentation','documentation'],
 ['Add Playwright end-to-end browser tests for the checkout journey','browser-testing'],
 ['Audit authentication authorization vulnerabilities and secret handling','security-review'],
 ['Build a Python pandas ETL data processing and analytics pipeline','python-data'],
 ['Fix GitHub Actions CI workflow to run tests and release builds','ci-automation']
];
const negative=[
 'Change one button label in a known file',
 'What time is it in Tokyo?',
 'Summarize this short paragraph',
 'Format a date as YYYY-MM-DD',
 'Explain this single function',
 'Rename one local variable in a small file',
 'Change an isolated heading in the README',
 'What is the difference between two numbers?'
];

test('skill routing benchmark selects the intended skill for representative specialist tasks',()=>{
 const results=positive.map(([task,expected])=>{
  const result=rankSkills({task,skills});
  return {task,expected,actual:result.recommendations[0]?.name||null,status:result.status};
 });
 const failures=results.filter(x=>x.actual!==x.expected);
 assert.deepEqual(failures,[],JSON.stringify(results,null,2));
 assert.equal(results.length,8);
});

test('skill routing abstains on routine or unrelated tasks',()=>{
 const results=negative.map(task=>({task,...rankSkills({task,skills})}));
 const falsePositives=results.filter(x=>x.status==='recommended');
 assert.deepEqual(falsePositives,[],JSON.stringify(results,null,2));
});

test('skill routing reports measurable precision and coverage without claiming model quality',()=>{
 const hits=positive.filter(([task,expected])=>rankSkills({task,skills}).recommendations[0]?.name===expected).length;
 const falsePositives=negative.filter(task=>rankSkills({task,skills}).status==='recommended').length;
 const precision=hits/(hits+falsePositives||1);
 assert.equal(precision,1);
 assert.equal(hits/positive.length,1);
});
