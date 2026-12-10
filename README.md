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
- **Output compression:** `pilah filter` strips repetitive noise from tool outputs while preserving 100% of error messages and stack traces.
- **Deterministic verification:** `pilah_verify` evaluates structured test evidence before closing tasks.

---

## Key Capabilities

1. **Incremental Code Graph (`O(|changed|)`):** Single-file modifications patch SQLite in `< 15ms` rather than rebuilding the full project graph.
2. **Exact Direct Importers:** Finds depth-1 consumers and dependent tests in a single call.
3. **Refactored MCP App Dashboard:** Minimal, intuitive 6-section control center (`ui://pilah/app.html`) answering core status, activity, context, and performance questions in 5 seconds.
4. **Native CLI Output Filter:** Zero-dependency stream filter for `git_status`, `git_diff`, check logs, and test outputs.
5. **Native Runtime Visibility:** Integrates directly with Antigravity CLI statusline (`statusLine.command`) and conversation progress indicators with 9 accurate runtime states.
6. **Zero External Runtime Dependencies:** Pure Node.js (`>= 22.13.0`) built-in modules (`node:fs`, `node:path`, `node:crypto`, `node:sqlite`).
7. **Strict Sandbox Security:** Fail-closed workspace trust model, symlink protection, path traversal defense, and local-only SQLite storage.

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
| `pilah_context` | Code graph queries, symbol outlines, instruction audit | `workspace`, `action`, `task`, `query` |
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
| `pilah filter` | Compress verbose stdin tool output while preserving errors |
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

- [Getting Started](docs/getting-started.md): Installation options, workspace authorization, and first walkthrough.
- [Configuration & CLI](docs/configuration.md): Environment variables, statusline integration, and compatibility.
- [Architecture & Design](docs/architecture.md): Operating philosophy, incremental SQLite graph, output filter, and tool contracts.
- [Contributing](CONTRIBUTING.md): Development guide, running tests, and code standards.
- [Changelog](CHANGELOG.md): Version history and release notes.

---

## License

[MIT](LICENSE) © Alif Akbar
