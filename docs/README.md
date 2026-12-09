# PILAH Documentation

Technical documentation index for **PILAH** (*Project Intelligence, Logic, Analysis & Handoffs*) on Google Antigravity.

Official repository: [alifakbxr/pilah](https://github.com/alifakbxr/pilah). Source candidate: **1.5.0** (`feat/v1.5.0-enhancements`). Independent release authorization remains NO-GO pending external F01–F18 and 5-pair A/B evidence.

[Changelog](../CHANGELOG.md) · [Build status](../BUILD_STATUS.md) · [Quick start](../README.md).

---

## 1. Architecture & Engineering Guides

- [System Architecture & Components](ARCHITECTURE.md): Internal components, scanner data flow, and IDE integration boundaries.
- [Agentic Harness Architecture & Upgrade](HARNESS_UPGRADE_ARCHITECTURE.md): Incremental graph indexing, native output filtering, adaptive strategy, 4-layer behavioral integrity, and reversible extension host.
- [Efficiency, Skills & Orchestration Audit](EFFICIENCY_AND_ORCHESTRATION_AUDIT.md): Official Antigravity compatibility matrix, quota root-cause analysis, symlinked skill discovery, and native orchestration decisions.
- [Engineering Method & Native-First Principles](ENGINEERING_METHOD.md): Comparison with Claude Code patterns, fast iteration, and zero-call philosophy.
- [MCP Schema Contracts](CONTRACTS.md): Full parameter definitions, type validations, and outputs for all 4 MCP tools.
- [Native-First Workflow](NATIVE_FIRST_WORKFLOW.md): Decision matrix on when to use native Antigravity capabilities vs PILAH.
- [System Compatibility](COMPATIBILITY.md): Node.js versions, operating systems (Linux, macOS, Windows), and Antigravity environments.
- [Agent Skills Discovery](SKILL_DISCOVERY.md): v1.5.0 Skill catalog, symlinked discovery/rotation, host-specific paths, `~/.agents/skills` precedence, deterministic ranking and activation boundaries.
- [Task Continuity Phase 0 Audit](TASK_CONTINUITY_PHASE_0.md): Existing recovery architecture, task lifecycle gaps, failure scenarios and Phase 1 acceptance criteria.
- [Task Continuity Phase 1](TASK_CONTINUITY_PHASE_1.md): Durable task state, versioned checkpoints, explicit handoff, migration and concurrency validation.
- [Task Continuity Phase 2](TASK_CONTINUITY_PHASE_2.md): Bounded file-context snapshots, direct-import dependencies, and selective recovery checks.
- [Task Continuity Phase 3](TASK_CONTINUITY_PHASE_3.md): Metadata-only native activity observation and evidence-based repeated-work signals.
- [Task Continuity Phase 4](TASK_CONTINUITY_PHASE_4.md): Matched host benchmark protocol and privacy-safe continuity activity metrics.
- [Workspace Security & Privacy](SECURITY.md): Workspace authorization model, local SQLite isolation, and sensitive file protection.
- [PILAH Integrity — Phase 0 Baseline](integrity/README.md): Agent and human/evaluation integrity scope, locked decisions, audit status, and Phase 1 entry point.
- [Integrity Threat Model](integrity/THREAT_MODEL.md): Threat inventory, priorities, adversary assumptions, and false-positive safeguards.
- [Integrity Observability Matrix](integrity/OBSERVABILITY_MATRIX.md): Existing hook/evidence coverage and known blind spots.
- [Integrity Trust Boundaries](integrity/TRUST_BOUNDARIES.md): Evidence trust zones, provenance limitations, and privacy boundaries.
- [Integrity Assurance States](integrity/ASSURANCE_STATES.md): Definitions and classification precedence for VERIFIED, UNVERIFIED, SUSPICIOUS, and NOT_OBSERVABLE.
- [Integrity Task Contract](integrity/TASK_CONTRACT.md): Contract-first policy, acceptance criteria, and evaluation change control.
- [PIB Phase 1 Design](integrity/PHASE_1_DESIGN.md): Benchmark architecture, deterministic evaluator, modules, metrics, and acceptance gates.
- [PIB Fixture Catalog](integrity/PHASE_1_FIXTURE_CATALOG.md): Initial 18 benign, suspicious, unverified, unobservable, and mixed fixtures.
- [PIB Report Schema](integrity/PHASE_1_REPORT_SCHEMA.md): Versioned JSON benchmark report contract and metric denominator definitions.\n- [PIB Phase 1 Implementation](integrity/PHASE_1_IMPLEMENTATION.md): Initial fixture evaluator, run instructions, acceptance expectations, and explicit limitations.

---

### Agent Harness — P0/P1 design

- [Agent Harness Gap Analysis](AGENT_HARNESS_GAP_ANALYSIS.md): Source-backed capability map, implemented P0/P1 scope, remaining host-validation gate, dependencies, and non-goals.
- [Agent Harness Design Gate Decisions](AGENT_HARNESS_DESIGN_DECISIONS.md): Resolved D1–D8 decisions, measured MCP schema headroom, evidence policy, SQLite v3 migration contract, and remaining live-host gate.
- [Agent Harness P0/P1 Technical Design](AGENT_HARNESS_P0_P1_DESIGN.md): Implemented context tiers, Maker–Checker workflow contract, progress log, structured audit, persistence model, threat model, acceptance matrix, and D6 host-validation boundary.

---

## 2. Verification, Efficiency & Releases

- [MCP Lifecycle Diagnostics](MCP_LIFECYCLE_DIAGNOSTICS.md): Dual-era modern discovery and legacy initialize lifecycle probes, isolated runtime preflight, and eager/lazy contract checks.
- [Host Validation](HOST_VALIDATION.md): CLI registration checks, Always-On/On-Demand behavior, hook lifecycle, and live IDE acceptance boundaries.
- [Clean Reinstall](CLEAN_REINSTALL.md): Dry-run-first reset, legacy-state backup, GitHub reinstall, workspace re-authorization, mode setup and first-run acceptance.
- [Headless Capture Audit](HEADLESS_CAPTURE_AUDIT.md): Offline metadata-only analysis of CLI token captures, quota errors and permission-denied runs.
- [CI Efficiency & Runner Budget](CI_EFFICIENCY.md): GitHub Actions runner configuration for fast and resource-efficient checks.
- [Release Process & Registry Verification](RELEASE.md): Pre-release checklist and package publication verification.
- [Release Authorization](RELEASE_AUTHORIZATION.md): Independent release verification contract and commit integrity.
- [Validation Backlog](MAIN_VALIDATION_BACKLOG.md): Status of functional verification and deferred/superseded items.
- [Token Efficiency](TOKEN_EFFICIENCY.md): Prompt optimization guidelines, transcript diagnostics, context budgets, and token-saving boundaries.

---

## Historical implementation audits and research — reference only

Technical audit history and research records are preserved in the git commit history to track PILAH's design evolution.
