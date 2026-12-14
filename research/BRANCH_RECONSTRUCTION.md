# PILAH 1.5.0 — Branch History & Requirement Reconstruction

**Date:** 2026-12-14  
**Target Repository:** https://github.com/alifakbxr/pilah  
**Active Branch:** `feat/v1.5.0-enhancements` (Commit: `85899c54f3c94825a091cc673d1177d0856e4690`)  
**Main Branch:** `main` (Commit: `46b29a87680a828a144efca321519d374d159901`)  

---

## 1. Branch Divergence & Git History Reconstruction

### A. Branch Relationship
`main` currently stands at `46b29a87680a828a144efca321519d374d159901`, which is a revert of an earlier PR merge of `feat/v1.5.0-enhancements`.
`feat/v1.5.0-enhancements` contains 7 distinct commits ahead of `main`:

```text
85899c5 feat: implement multi-layer token optimization engine and agent efficiency router
2997246 docs: update documentation and finalize dashboard refactor for v1.5.0
6859241 refactor: overhaul codebase with new efficiency engine, streamlined docs, and secured CI workflows
c08a26a chore(release): bump candidate version and documentation to 1.5.0 on feat/v1.5.0-enhancements
28053e6 perf(rules): trim AGENTS.md footprint and update contract schemas
82cda5d feat(p2-coach): add recurring failure-pattern aggregation across task_reviews, task_activity, and incidents
8ec9d02 perf(hooks,skills): skip SQLite creation in file-hook on uninitialized workspaces and trim SKILL.md frontmatter
cdb5411 docs(audit): record measured 301-file benchmark data on feat/v1.5.0-enhancements
```

### B. Changes Added in `feat/v1.5.0-enhancements` (vs `main`)
- **Inserted Code Footprint:** +6,821 lines inserted across 112 modified/added files.
- **Key Modules Added:**
  - `src/compact-continuity.mjs`: 3-tier token-budgeted state distillation and post-compact drift verification.
  - `src/context-compressor.mjs`: Layer A semantic instruction compression preserving code blocks & commands.
  - `src/dashboard-model.mjs`: Pure presentation model for MCP App dashboard refactor.
  - `src/data-intelligence.mjs`: Read-only context intelligence with provenance and secret filtering.
  - `src/efficiency-engine.mjs`: Cache hit-rate tracking, repeated file read detection, and loop guard.
  - `src/managed-agent-manifest.mjs`: Scaffolding for managed agent manifests (`pilah managed-agent`).
  - `scripts/statusline.mjs` & `statusline.sh`: Native Antigravity CLI statusline integration.
  - `benchmarks/optimization-suite.mjs` & `edit-verify-bench.mjs`: Executable optimization benchmark suite.

### C. Reconstructed Deleted Documentation (from `main`)
During the v1.5.0 documentation consolidation, several detailed design and integrity documents were replaced by streamlined guides in `docs/`:
1. `docs/AGENT_HARNESS_DESIGN_DECISIONS.md`: Recorded D1–D8 gates (D1 progress log contract, D2 mandatory plan binding, D3 review/evidence append-only tables, D4 MCP schema budget <=6,200 bytes, D5 revision binding, D6 reviewer handoff, D7 evidence policy, D8 SQLite v3 migration).
2. `docs/HARNESS_UPGRADE_ARCHITECTURE.md`: Detailed baseline v1.3.2 bottlenecks (full re-parse on single file edit, lack of native output compression, static workflow heuristics, fragmented integrity reporting).
3. `docs/integrity/THREAT_MODEL.md` & `TRUST_BOUNDARIES.md`: Defined agent-side and evaluator-side threat models, trust zones Z0–Z5, and hashing limitations.

---

## 2. Restored Acceptance & Design Invariants

To ensure no working capability is lost during the Always-On transformation, all prior design decisions must remain enforced:

1. **D1 — Canonical Progress Log Contract:** Four required single-line strings (`done_so_far`, `still_broken`, `next_step`, `remember_next_time`) when supplied.
2. **D2 — Mandatory Plan Binding:** Persisted plans must bind to the active task ID and snapshot SHA.
3. **D4 — Hard MCP Schema Budget:** Public MCP tool schema total size must remain <= 6,200 bytes (currently 5,582 bytes).
4. **D8 — SQLite Migration Safety:** Additive schema updates only; no lossy column backfills or raw database drops.
5. **Zero External Runtime Dependencies:** Pure Node.js ESM (`>=22.13.0`) + built-in `node:sqlite`.
