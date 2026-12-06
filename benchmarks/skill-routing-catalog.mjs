#!/usr/bin/env node
import { discoverSkills } from '../src/skill-catalog.mjs';
import { rankSkills } from '../src/skill-ranking.mjs';

const { skills, total } = discoverSkills({
  host: 'ide',
  home: process.env.HOME
});

const cases = [
  { task: 'Fix a typo in one Vue component', expectPilah: false },
  { task: 'Change one button label in a known file', expectPilah: false },
  { task: 'Rename one local variable in a small file', expectPilah: false },
  { task: 'Trace uncertain changes across multiple files before editing code', expectPilah: true },
  { task: 'Analyze cross-file impact and identify dependent files before refactoring', expectPilah: true },
  { task: 'Map project dependencies and retrieve relevant code context for a task', expectPilah: true },
  { task: 'Review the blast radius of changing a shared Laravel service', expectPilah: true },
  { task: 'Telusuri dampak perubahan kode lintas file sebelum melakukan refactor', expectPilah: true },
  { task: 'Analisis dependensi dan cari konteks kode yang relevan sebelum mengubah beberapa file', expectPilah: true }
];

const results = cases.map(({ task, expectPilah }) => {
  const result = rankSkills({ task, skills });
  const pilah = result.recommendations.find(item =>
    item.name === 'pilah' || item.name === 'pilah:pilah' || item.name.endsWith(':pilah')
  );

  return {
    task,
    expected: expectPilah ? 'PILAH' : 'NO_PILAH',
    status: result.status,
    confidence: result.confidence || null,
    recommendations: result.recommendations.map(item => ({
      name: item.name,
      score: item.score,
      confidence: item.confidence
    })),
    pilahIncluded: Boolean(pilah),
    correct: Boolean(pilah) === expectPilah
  };
});

const positive = cases.filter(item => item.expectPilah).length;
const negative = cases.length - positive;
const hits = results.filter(item => item.expected === 'PILAH' && item.pilahIncluded).length;
const falsePositives = results.filter(item => item.expected === 'NO_PILAH' && item.pilahIncluded).length;

process.stdout.write(JSON.stringify({
  benchmark: 'pilah-intent-routing-real-catalog',
  catalog: {
    reportedTotal: total,
    loadedSkills: skills.length,
    pilahEntries: skills.filter(item =>
      item.name === 'pilah' || item.name === 'pilah:pilah' || item.name.endsWith(':pilah')
    ).map(item => item.name)
  },
  metrics: {
    positiveCases: positive,
    positiveHits: hits,
    positiveRecall: positive ? Number((hits / positive).toFixed(3)) : null,
    negativeCases: negative,
    falsePositives,
    negativeSpecificity: negative ? Number(((negative - falsePositives) / negative).toFixed(3)) : null
  },
  notes: 'Uses the local Antigravity Skill catalog. Measures deterministic recommendation inclusion only; it does not prove Skill activation, agent adoption, task quality, or token savings.',
  results
}, null, 2) + '\\n');
