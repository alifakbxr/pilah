import test from 'node:test';
import assert from 'node:assert/strict';
import { rankSkills } from '../src/skill-ranking.mjs';

const skills = [
  {
    name: 'pilah:pilah',
    description: 'Use PILAH for cross-file dependency mapping and tracing, codebase context retrieval, impact analysis, blast-radius assessment, and uncertain multi-file refactoring. Gunakan untuk pemetaan dan penelusuran dependensi, analisis dampak perubahan lintas file, dan pencarian konteks kode sebelum refactor.',
    source: 'plugin'
  },
  {
    name: 'angular-ui-patterns',
    description: 'Modern Angular UI patterns for loading states, error handling, and data display. Use when building UI components, handling async data, or managing component states.'
  },
  {
    name: 'founder-consumer',
    description: 'The consumer panel. Spins up a swarm of buyer sub-agents trained on target customers to simulate buyers and validate demand.'
  },
  {
    name: 'ai-code-generation-guardrails',
    description: 'Use when reviewing AI-generated code before merge or execution: plan AST security checks, isolated behavior tests and evidence.'
  },
  {
    name: 'ai-code-review-triage',
    description: 'Review AI-authored pull requests; separate defect detection, product-context checks, and scoped human sign-off.'
  },
  {
    name: 'api-contract-testing',
    description: 'Design and review API contract tests across providers and consumers. Use for schema changes, compatibility regressions and client integration failures.'
  },
  {
    name: 'taylor-otwell-standards',
    description: 'Contribution and coding standards aligned with Taylor Otwell philosophy for Laravel ecosystem PRs and code review.'
  },
  {
    name: 'vue-ui',
    description: 'Vue JavaScript frontend components, reactive state, composables, user interface interactions.'
  },
  {
    name: 'security-review',
    description: 'Security audit, threat modeling, authentication, authorization, secrets and vulnerabilities.'
  },
  {
    name: 'laravel-api',
    description: 'Laravel PHP REST API controllers, request validation, authorization middleware and backend endpoints.'
  }
];

const pilahTasks = [
  'Trace uncertain changes across multiple files before editing code',
  'Analyze cross-file impact and identify dependent files before refactoring',
  'Map project dependencies and retrieve relevant code context for a task',
  'Review the blast radius of changing a shared Laravel service',
  'Telusuri dampak perubahan kode lintas file sebelum melakukan refactor',
  'Analisis dependensi dan cari konteks kode yang relevan sebelum mengubah beberapa file'
];

const routineTasks = [
  'Fix a typo in one Vue component',
  'Change one button label in a known file',
  'Rename one local variable in a small file',
  'Change an isolated heading in the README'
];

test('recommends PILAH for cross-file, dependency, context and impact tasks', () => {
  for (const task of pilahTasks) {
    const result = rankSkills({ task, skills });
    const pilah = result.recommendations.find(item => item.name === 'pilah:pilah');

    assert.ok(pilah, task + ': PILAH should be in the recommendation set');
    assert.equal(pilah.match_basis.intent.eligible, true, task);
    assert.equal(pilah.confidence, 'high', task);
  }
});

test('abstains on routine isolated edits, including the observed false-positive prompts', () => {
  for (const task of routineTasks) {
    const result = rankSkills({ task, skills });
    assert.equal(result.status, 'skipped', task);
    assert.deepEqual(result.recommendations, [], task);
  }
});

test('does not recommend PILAH for unrelated specialist tasks', () => {
  const cases = [
    'Implement Laravel API endpoint validation and authorization middleware',
    'Build Vue components and frontend interactions',
    'Audit authentication authorization vulnerabilities and secret handling',
    'Design API contract tests for provider compatibility regressions'
  ];

  for (const task of cases) {
    const result = rankSkills({ task, skills });
    assert.equal(
      result.recommendations.some(item => item.name === 'pilah:pilah'),
      false,
      task
    );
  }
});

test('keeps relevant specialist guidance alongside PILAH for a Laravel blast-radius task', () => {
  const result = rankSkills({
    task: 'Review the blast radius of changing a shared Laravel service',
    skills
  });

  assert.ok(result.recommendations.some(item => item.name === 'pilah:pilah'));
  assert.ok(result.recommendations.some(item =>
    item.name === 'taylor-otwell-standards' || item.name === 'laravel-api'
  ));
});

test('generic words and usage history cannot create a PILAH match', () => {
  const result = rankSkills({
    task: 'Write a product roadmap for next quarter',
    skills,
    usage: { 'pilah:pilah': 1000 }
  });

  assert.equal(
    result.recommendations.some(item => item.name === 'pilah:pilah'),
    false
  );
});

test('manual-only Skills remain excluded', () => {
  const manual = {
    name: 'manual-review',
    description: 'Review cross-file impact and dependency mapping',
    disableModelInvocation: true
  };

  const result = rankSkills({
    task: 'Analyze cross-file impact and dependency mapping before refactoring',
    skills: [manual]
  });

  assert.equal(result.status, 'no_match');
});
