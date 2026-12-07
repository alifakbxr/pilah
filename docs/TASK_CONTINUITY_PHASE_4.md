# PILAH Task Continuity — Phase 4 Benchmark & Measurement

**Status:** Evaluator instrumentation implemented and CI validated (run #47023195694); live host experiment not yet run.  
**Purpose:** Measure continuity behavior separately from provider token usage and independent task quality.

## Existing benchmark foundation

Phase 4 extends the existing offline Antigravity A/B pipeline:
- `benchmarks/ab-evaluate.mjs` validates matched captures, official usage and independent acceptance.
- `benchmarks/capture-quality.mjs` rejects denied, incomplete or failed captures.
- `scripts/audit-headless-captures.mjs` remains a separate metadata-only audit.
- No second token evaluator or new model-call harness is introduced.

## New continuity metrics

For terminal tool events visible in a capture, the evaluator now reports:
- file read/write event counts;
- number of observed file targets and target coverage;
- unique targets and repeated events (same SHA-256 target fingerprint);
- terminal command event counts, repeated normalized command fingerprints and failures;
- explicit PILAH task operations: start, checkpoint, status, handoff, context capture, context restore and loop check;
- matched-pair median deltas for repeated reads, repeated writes, repeated commands and continuity operation counts.

Only aggregate counts leave the parser. Raw paths, command strings, error bodies, prompts, source and fingerprints are not emitted. Missing path metadata remains unknown; the evaluator does not infer zero repeats from an unreadable/unsupported tool payload.

The host event schema is not universal. The parser uses a narrow allowlist and recognizes only object-valued parameter fields. Target coverage is reported so a low repeat count with poor path visibility cannot be mistaken for an improvement.

## Controlled host experiment

Run **at least five counterbalanced matched pairs per configuration**. Use the same fixed task and source snapshot for each pair. Keep model, effort, Antigravity build, OS, permissions, tool availability, network/provider conditions and acceptance rubric fixed. Randomize which variant runs first within each pair. Use fresh conversations and reset the fixture to the exact same commit before every run.

Minimum configurations:
1. Native, no PILAH continuity.
2. PILAH Task Continuity enabled, with explicit task start/checkpoint/handoff/context recovery.
3. Optional PILAH on-demand baseline, if evaluating activation overhead separately.

Use a frozen task with deterministic interruption points:
- after initial research and before implementation;
- after an implementation edit and before verification;
- after a simulated agent/session handoff;
- after a captured dependency changes.

Each run must produce the same required artifact and pass the same independent acceptance checks. Do not tell one variant the expected implementation or acceptance answer that the other does not receive. For handoff trials, make the receiving conversation genuinely distinct and link it using the explicit task ID; do not fabricate continuity by reusing one conversation.

### Capture

Use the Antigravity CLI's supported headless JSONL capture with the same pinned task prompt and host settings. Save one JSONL and one stderr file per run in a private directory. Keep raw captures local: they can contain prompts, source, paths and credentials. The evaluator reads captures locally and emits only metadata.

Example manifest shape (paths are private local filenames relative to the manifest directory):

```json
{
  "schema": "pilah-ab-evaluation-v1",
  "setup": {
    "task_id": "continuity-01",
    "snapshot_sha": "PINNED_COMMIT_SHA",
    "model": "PINNED_MODEL",
    "effort": "PINNED_EFFORT",
    "antigravity_version": "PINNED_BUILD",
    "permissions": "IDENTICAL_POLICY",
    "evaluation_version": "task-continuity-v1"
  },
  "scenarios": ["artifact_correctness", "regression_tests", "handoff_integrity", "freshness"],
  "runs": [
    {
      "variant": "native",
      "repeat": 1,
      "capture": "native-01.jsonl",
      "acceptance": {
        "artifact_correctness": "passed",
        "regression_tests": "passed",
        "handoff_integrity": "passed",
        "freshness": "passed"
      }
    },
    {
      "variant": "pilah-on-demand",
      "repeat": 1,
      "capture": "pilah-01.jsonl",
      "acceptance": {
        "artifact_correctness": "passed",
        "regression_tests": "passed",
        "handoff_integrity": "passed",
        "freshness": "passed"
      }
    }
  ]
}
```

The acceptance object is a recorded verdict, not independent proof. Only an external evaluator callback can authorize accepted-task medians. Keep that evaluator independent from the tested agent and freeze its rubric before the first run.

### Run evaluator

```sh
node benchmarks/ab-evaluate.mjs /private/benchmark/manifest.json > /private/benchmark/report.json
node scripts/export-benchmark.mjs /private/benchmark/report.json > /private/benchmark/report-sanitized.json
```

Do not commit raw captures or manifests containing private paths. Inspect sanitized output before sharing.

## Source validation

GitHub Actions [run #47023195694](https://github.com/alifakbxr/pilah/actions/runs/47023195694) passed all three Node 24 operating-system jobs:
- Ubuntu: 450 passed, 0 failed.
- macOS: 450 passed, 0 failed.
- Windows: 449 passed, 1 skipped, 0 failed.

The suite covers repeated-read fingerprinting, path/command privacy, missing path metadata, serialized MCP arguments, matched activity deltas and sanitized export. Syntax, Skill Routing Benchmark, release/schema checks and package dry-run also passed.

## Metrics that remain unavailable

The headless capture does not reliably expose exact bytes reread, per-operation checkpoint latency, selective restore latency, context snapshot size or a complete host event stream on every version. These remain `null/not measured`; do not substitute local estimated tokens, elapsed whole-task duration, weekly quota percentage or path event counts.

For source-level deterministic checks, use the Phase 1–3 behavioral tests. Those tests validate implementation contracts; they are not a substitute for a real host benchmark.

## Acceptance and interpretation

A benchmark may report:
- official provider `usage.total_tokens` only when present and internally consistent;
- attempt usage separately from mechanically complete and independently accepted usage;
- repeated file/command event counts only for observed, allowlisted metadata;
- target coverage and matched-pair deltas, without causal savings language.

A lower repeated-read count is a behavioral observation, not proof of fewer tokens. A token reduction is not an improvement if acceptance fails, denied actions occur, or task correctness regresses. No quota savings are inferred.

**Phase 4 implementation completion does not mean empirical benefit is established.** The live experiment remains operator-run and requires at least five matched pairs per configuration.
