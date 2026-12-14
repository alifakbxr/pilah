# PILAH

**Native-first engineering intelligence harness and Model Context Protocol (MCP) server for Google Antigravity.**

[![CI Test & Quality Gate](https://github.com/alifakbxr/pilah/actions/workflows/ci.yml/badge.svg)](https://github.com/alifakbxr/pilah/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![npm version](https://img.shields.io/npm/v/@aliip/pilah.svg)](https://www.npmjs.com/package/@aliip/pilah)

PILAH equips AI coding agents in Google Antigravity with incremental code graphs, change blast-radius analysis, deterministic output compression, and revision-bound verification while maintaining **zero external runtime dependencies**.

---

## Why PILAH?

AI coding agents often struggle on larger projects:
- **Context Blindness:** Agents frequently re-read entire files to understand cross-file dependencies, rapidly exhausting token quotas.
- **Log Noise:** Lengthy test suites, git diffs, and search outputs dump thousands of lines into the conversation window.
- **Ungrounded Changes:** Agents assert that changes are complete without verifying that dependent callers and tests still pass.

PILAH solves this with a **native-first** approach:
- **0 calls for clear, local tasks.** The agent acts natively without overhead.
- **1 scoped call for cross-file risk.** The agent queries exact direct importers and related tests via `pilah_impact`.
- **Output compression:** `pilah filter` strips repetitive noise from tool outputs while preserving critical error messages and stack traces with Tee raw recovery.
- **Deterministic verification:** `pilah_verify` evaluates structured test evidence before closing tasks.

---

## Key Capabilities

1. **Incremental Code Graph (`O(|changed|)`):** Single-file modifications patch SQLite in `< 15ms` rather than rebuilding the full project graph.
2. **Multi-Layer Optimization Engine (Layers A–E):** Deterministic local compression of inputs (42.0% payload reduction), command-aware output filtering with Tee raw recovery (74.8% to 95.7% payload reduction), targeted code slicing (97.6% payload reduction), and cross-turn SHA-256 fragment deduplication (57.0% payload reduction), achieving **74.2% weighted payload reduction** across 12 local synthetic benchmark workloads (`ceil(chars/4)` proxy; not provider billing telemetry).
3. **Agent Efficiency & Subagent Tax Advisor:** Classifies tasks across 5 complexity tiers (`SIMPLE` to `HIGH_RISK`) and advises against subagent spawning when estimated spawn tax exceeds execution savings (65.7% synthetic payload reduction on routine work; advisory only—Antigravity owns agent selection).
4. **Compact Continuity:** Distills active task state into budgeted Tier 1/2 bundles (95.6% payload reduction) and verifies file/git state across `/compact` boundaries.
5. **Exact Direct Importers:** Finds depth-1 consumers and dependent tests in a single call.
6. **Native Runtime Visibility & Interactive MCP Status UI:** Integrates with Antigravity CLI statusline (`statusLine.command`), session-isolated runtime state (12 lifecycle states), and an interactive SEP-1865 MCP App card (`ui://pilah/status.html` via `pilah_context` `_meta.ui.resourceUri`, host theme sync, auto-resize, and `Refresh` tool call) verified on Antigravity Desktop App, with plain-text fallback for CLI/IDE.
7. **Zero External Runtime Dependencies:** Pure Node.js (`>= 22.13.0`) built-in modules (`node:fs`, `node:path`, `node:crypto`, `node:sqlite`).
8. **Strict Sandbox Security:** Fail-closed workspace trust model, symlink protection, POSIX `0o600` recovery storage, path traversal defense, no raw prompt persistence/telemetry, and local-only SQLite storage.

### Current Limitations & Measured Evidence
- **Advisory Activation:** `PreInvocation` classifies tasks (`lastUserInput`) and injects bounded advisory hints for cross-file/high-risk work; Antigravity and the model remain in control of tool execution.
- **Measured Benchmark Scope (Gemini 4 Neon Medium, 30 accepted trials):** Confirmed 100% zero-call exit on simple single-file tasks (`-7.2%` median latency vs Native) and 100% live `pilah_impact` adoption on 109-file cross-file tasks (`-2` median tool calls, `+2.0%` median latency vs Native). Claims of `10x` speedup or `>90%` quota reduction are **not proven**.
- **Pending External Gates:** Independent third-party F01–F18 application security acceptance (`#188`) and separate Gemini Hydrogen Free tier benchmark coverage (`#196`) remain open.

---

## Installation

### Global CLI (npm)
```bash
npm install -g @aliip/pilah
```

### Antigravity CLI Plugin (`agy`)
```bash
agy plugin install @aliip/pilah
```

### From Source
```bash
git clone https://github.com/alifakbxr/pilah.git
cd pilah
npm link
```

Verify your installation:
```bash
pilah doctor
```

---

## Quick Start

1. **Authorize your project workspace:**
   ```bash
   pilah allow /path/to/your/project
   ```

2. **Run an impact analysis:**
   ```bash
   pilah impact /path/to/your/project src/storage.mjs
   ```

3. **Use with Antigravity:**
   Prompt your agent naturally:
   > *"Inspect the blast radius of modifying src/storage.mjs before making changes."*

---

## MCP Tools Reference

PILAH exposes 4 compact tools via stdio:

| Tool | Purpose | Primary Inputs |
| :--- | :--- | :--- |
| `pilah_context` | Code graph queries, slices, compact continuity, orchestration | `workspace`, `action`, `task`, `query`, `budget_tokens` |
| `pilah_impact` | Change blast-radius analysis & direct importers | `workspace`, `changed`, `depth`, `summary`, `cursor` |
| `pilah_verify` | Test evidence assessment & handoff verification | `workspace`, `operation`, `criteria`, `artifact` |
| `pilah_evidence` | Task lifecycle, checkpoints & Maker-Checker progress | `workspace`, `operation`, `task_id`, `progress_log` |

---

## CLI Reference Summary

| Command | Description |
| :--- | :--- |
| `pilah doctor [--public]` | Inspect runtime, workspace trust, and plugin health |
| `pilah status [--json]` | Show current runtime state and task execution duration |
| `pilah hooks [--limit 15]` | Display live hook pipeline summary and recent events |
| `pilah allow <path>` | Authorize a workspace for PILAH analysis |
| `pilah revoke <path>` | Revoke access to a workspace |
| `pilah filter [--command cmd] [--tee] [--raw id] [--compress]` | Compress stdin output/prose with Tee raw recovery |
| `pilah inspect <path>` | Index project and display code graph coverage |
| `pilah impact <path> [files]` | Analyze blast radius and affected tests |
| `pilah mode [always-on\|on-demand]` | Set active hook mode |
| `pilah toggle` | Switch between always-on and on-demand modes |
| `pilah compact [on\|off]` | Toggle compact communication mode |
| `pilah autofilter [on\|off]` | Toggle automatic test/git output compression |
| `pilah autotrust [policy]` | Set workspace auto-trust policy |
| `pilah tokens` | Read local Antigravity conversation token metrics |

---

## Documentation

- [Documentation Index](docs/README.md): Overview of available guides.
- [Getting Started](docs/getting-started.md): Installation options, workspace authorization, and first walkthrough.
- [Configuration & CLI](docs/configuration.md): Environment variables, statusline integration, and compatibility.
- [Architecture & Design](docs/architecture.md): Operating philosophy, incremental SQLite graph, output filter, and tool contracts.
- [Contributing](CONTRIBUTING.md): Development guide, running tests, and code standards.
- [Security](SECURITY.md): Supported versions and vulnerability reporting.
- [Code of Conduct](CODE_OF_CONDUCT.md): Community standards.
- [Changelog](CHANGELOG.md): Version history and release notes.

---

## License

[MIT](LICENSE) © Alif Akbar
