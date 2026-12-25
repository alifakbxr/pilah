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

PILAH solves this with a **CLI-first, native-first** approach (MCP optional):
- **0 calls for clear, local tasks.** The agent acts natively without overhead.
- **1 local CLI brief for cross-file risk.** `pilah brief <workspace>` combines incremental sync, changed-file discovery, impact analysis, revision-cached context assembly, and task-bound integrity assessment in one call—without requiring an MCP server.
- **Output compression:** `pilah filter` strips repetitive noise from tool outputs while preserving critical error messages and stack traces with Tee raw recovery.
- **Deterministic verification:** `pilah integrity` and optional `pilah_verify` evaluate task- and revision-bound test evidence before closing tasks.

---

## Key Capabilities

1. **Incremental Code Graph (`O(|changed|)`):** Single-file modifications patch SQLite in `< 15ms` rather than rebuilding the full project graph.
2. **Zero-Turn Inline Hook Impact:** On high-risk or multi-hop tasks targeting indexed files, `PreInvocation` computes the reverse-import blast radius directly from the local read-only SQLite index and injects a compact consumer/test summary inline—eliminating the 2-turn lazy-MCP schema discovery tax (`read_file` + `call_mcp_tool`). Isolated leaf files and generic prompts without concrete dependency risk stay silent.
3. **Deterministic Local Output Filtering & Slicing:** Command-aware output filtering (`pilah filter`) strips repetitive log/test noise with Tee raw recovery, paired with targeted symbol slicing and SHA-256 fragment deduplication. These reduce local text payloads deterministically; they are **not** provider billing telemetry or proven weekly quota savings.
4. **Compact Continuity:** Distills active task state into budgeted Tier 1/2 bundles and verifies file/git state across `/compact` boundaries.
5. **Exact Reverse Importers & Multi-Hop Barrels:** Traces direct importers, barrel re-exports, transitive consumers (depth 1–6), and dependent tests locally.
6. **Native Runtime Visibility & Interactive MCP Status UI:** Integrates with Antigravity CLI statusline (`statusLine.command`), session-isolated runtime state (12 lifecycle states), and an interactive SEP-1865 MCP App card (`ui://pilah/status.html` via `pilah_context` `_meta.ui.resourceUri`, host theme sync, auto-resize, and `Refresh` tool call) verified on Antigravity Desktop App, with plain-text fallback for CLI/IDE.
7. **Zero External Runtime Dependencies:** Pure Node.js (`>= 22.13.0`) built-in modules (`node:fs`, `node:path`, `node:crypto`, `node:sqlite`).
8. **Strict Sandbox Security:** Fail-closed workspace trust model, symlink protection, POSIX `0o600` recovery storage, path traversal defense, no raw prompt persistence/telemetry, and local-only SQLite storage.

### Current Limitations & Measured Evidence
- **Inline-First & Evidence-Gated Activation:** `PreInvocation` classifies tasks (`lastUserInput`) and suppresses passive hints for simple edits, unique-symbol renames, and generic prompts without concrete multi-hop/shared-contract/security risk. When indexed targets have real reverse importers, PILAH injects a compact impact summary directly in the hook; Antigravity and the model remain in control of tool execution.
- **Measured Historical Benchmark Evidence (80 live trials: 64 Gemini 4 Neon Medium + 16 Gemini 4 Hydrogen Medium):** On simple single-file tasks (`L1`, `S1`, `E1`), PILAH exited with zero MCP calls (`-7.2%` to `-17.8%` latency vs Native, within normal variance). On 109–500 file cross-file tasks where earlier versions triggered 2-turn lazy-MCP discovery, PILAH added `+2.0%` to `+56.9%` latency in 7 of 8 complex scenarios (winning 1 of 8: 3-hop transitive `-11.9%` latency, `-3` tool calls), while Native also achieved 100% acceptance. Claims of `10x` speedup or measurable weekly quota reduction are **not proven**.
- **Pending External Gates:** Independent third-party F01–F18 application security acceptance (`#188`), live re-validation of zero-turn inline hook impact on 1,500+ file monorepos, and separate Gemini Hydrogen Free tier benchmark coverage (`#196`) remain open.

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
