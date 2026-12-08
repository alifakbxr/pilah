# PILAH

**Fewer blind file reads. Faster cross-file answers. Verifiable code changes — without breaking native Google Antigravity.**

PILAH (*Project Intelligence, Logic, Analysis & Handoffs*) is a lightweight, local-first engineering harness for Google Antigravity. It stays out of the way on simple edits (`0` MCP calls), maps exact importers and symbol signatures in `1` call on cross-file work, compresses noisy terminal logs locally, and binds verification evidence to the exact source revision.

> **v1.4.0** · Zero external runtime dependencies · Local SQLite · 4 lazy MCP tools (`5,546` bytes minimal schema) · `584/584` local checks passing · Strict `agy plugin validate` clean.

[Quick start](#quick-start) · [Real benchmark](#real-measured-benchmark) · [Four MCP tools](#four-mcp-tools) · [CLI reference](#cli-reference) · [Documentation](docs/README.md) · [Changelog](CHANGELOG.md)

---

## Real measured benchmark

![PILAH v1.4.0 Real Measured Benchmark: Native vs Native + PILAH vs Other Hype Plugin](assets/benchmark-comparison.svg)

Measured directly via counterbalanced `agy -p --output-format json` (`agy 1.5.25`) on this repository (`3/3` ground-truth pass across every arm, `0` denied actions):

| Metric (3-task suite: T1 trivial, T2 cross-file importers, T3 multi-module trace) | Native | **Native + PILAH v1.4.0** | Measured Delta |
| --- | --- | --- | --- |
| **Wall-clock time (T1+T2+T3)** | `64.02s` | **`53.02s`** | **`-17.2%` faster** (`-11.00s`) |
| **Official total tokens** | `158,351` | **`156,467`** | **`-1.2%` fewer** (`-1,884` tokens) |
| **Total tool calls** | `9` | **`5`** | **`-44.4%` calls** (`T2`: `1` `pilah_impact` call, `0` reads) |
| **Total file reads** | `5` | **`2`** | **`-60.0%` reads** |
| **Static baseline overhead (T1 trivial)** | `0.0%` | **`+0.6%` (`+309` tok)** | vs `+6.0%` (`+2,996` tok) on a heavy snapshot plugin |
| **Local incremental sync (301-file fixture)** | `69.82 ms` (full) | **`11.90 ms`** (`1` file parsed) | **`5.87×` faster (`-83.0%`)** |
| **Local output filter (`pilah filter`)** | `6,826` chars | **`170` chars** (`2.08 ms`) | **`-97.5%` noise** (`100%` error lines preserved) |

*Honest boundary:* These are real, reproducible local measurements on `alifakbxr/pilah` (read-only T1–T3 tasks + deterministic Node.js benchmarks). Results vary by repository size, model, and prompt cache state. Independent external F01–F18 acceptance and 5-pair A/B release authorization remain tracked in [BUILD_STATUS.md](BUILD_STATUS.md).

---

## What PILAH improves

- **Stay native-first on simple work:** All 4 MCP tools are lazy-loaded. Simple single-file edits use native Antigravity tools with zero PILAH calls and only `~0.6%` static overhead.
- **Cut cross-file guesswork to 1 call:** `pilah_impact` returns exact `direct_importers` per file, reverse dependency chains, and candidate checks; `pilah_context(action="batch_query")` combines symbol signatures with bounded indexed `text_matches`.
- **Keep indexing fast on edits:** Single-file edits trigger `O(|changed|)` incremental SQLite graph patching (`11.9 ms` median on 301 files) instead of re-reading unchanged files.
- **Strip noisy logs without losing failures:** `pilah filter` deterministically compresses `git diff`, `git status`, check logs, build logs, and search output while preserving `100%` of errors and stack traces.
- **Prevent premature "done" claims:** `pilah_verify` and `pilah_evidence` bind verification runs, Maker–Checker audits, and 4-layer behavioral integrity verdicts (`VERIFIED`, `NEEDS_REVIEW`, `INCOMPLETE`, `BLOCKED`, `FAILED`) to the current source revision.
- **Stay aligned with latest Antigravity:** Supports `~/.agents/skills` discovery (with `~/.gemini` precedence), `Stop` hook & `cwd` fallback, fast-path session/file hooks, and Appearance typeface inheritance in the MCP App dashboard.

---

## Quick start

### 1. Install the Antigravity plugin

```sh
# Install from npmjs
agy plugin install @aliip/pilah

# Or install directly from GitHub (v1.4.0)
agy plugin install https://github.com/alifakbxr/pilah

# Confirm installation
agy plugin list --json
```

### 2. Install the CLI (optional global binary)

```sh
npm install -g @aliip/pilah@1.4.0
pilah doctor
```

### 3. Authorize your workspace & choose mode

```sh
# Authorize one project explicitly
pilah allow /path/to/your-project

# Fresh installs default to on-demand; opt in to always-on for proactive hooks & hints
pilah mode always-on
pilah mode status
```

<details>
<summary>Local development & verification commands</summary>

```sh
git clone https://github.com/alifakbxr/pilah.git
cd pilah
agy plugin install .
agy plugin validate --strict .
npm run check
npm run mcp:check
npm run benchmark:harness
node scripts/check-release.mjs
```

</details>

---

## Four MCP tools

PILAH intentionally keeps a compact **4-tool lazy MCP surface** (`5,546` bytes minimal schema) invoked via `call_mcp_tool`:

| Tool | Use when | What you get back |
| --- | --- | --- |
| `pilah_context` | Project layout, symbols, or multi-module flow is unclear | Budgeted context plan + adaptive strategy, hybrid `batch_query` (signatures + `text_matches`), bounded `slices`, `skeleton` |
| `pilah_impact` | An edit may affect callers or related checks | Exact `direct_importers` per file, reverse dependency blast radius, risk signals, and check candidates |
| `pilah_verify` | Acceptance criteria or review scope must be structured | Revision-bound Given/When/Then plans, read-only review packets, and machine-report assessment |
| `pilah_evidence` | Work spans turns, subagents, or Maker–Checker handoffs | Durable task checkpoints, progress logs, 4-layer behavioral integrity checks, and revision-bound Checker audits |

See [MCP contracts](docs/CONTRACTS.md) and [native-first workflow](docs/NATIVE_FIRST_WORKFLOW.md) for full schemas and guardrails.

---

## CLI reference

Run `pilah <command>` globally, or `node scripts/pilah.mjs <command>` inside a checkout:

```sh
node scripts/pilah.mjs doctor        # inspect runtime, SQLite, trusted workspaces & mode
node scripts/pilah.mjs hooks         # live 5-stage hook counts & recent observations
node scripts/pilah.mjs mode status   # on-demand (default) or always-on
node scripts/pilah.mjs toggle        # switch between always-on and on-demand
node scripts/pilah.mjs compact on    # tighten output budgets
node scripts/pilah.mjs autotrust active-only
node scripts/pilah.mjs allow /path/to/project
node scripts/pilah.mjs revoke /path/to/project
node scripts/pilah.mjs inspect /path/to/project
node scripts/pilah.mjs impact /path/to/project src/index.js
node scripts/pilah.mjs filter --kind auto --json < build.log
node scripts/pilah.mjs integrity /path/to/project <task_id>
node scripts/pilah.mjs tokens --limit 5 --json
```

---

## Documentation

- **Start here:** [Documentation index](docs/README.md) · [Architecture](docs/ARCHITECTURE.md) · [Harness upgrade design](docs/HARNESS_UPGRADE_ARCHITECTURE.md)
- **Workflow & contracts:** [Native-first workflow](docs/NATIVE_FIRST_WORKFLOW.md) · [MCP contracts](docs/CONTRACTS.md) · [Agent Skills discovery](docs/SKILL_DISCOVERY.md)
- **Security & compatibility:** [Security model](docs/SECURITY.md) · [Compatibility](docs/COMPATIBILITY.md) · [Host validation](docs/HOST_VALIDATION.md)
- **Status & releases:** [Build & registry status](BUILD_STATUS.md) · [Release process](docs/RELEASE.md) · [Release authorization](docs/RELEASE_AUTHORIZATION.md) · [Validation backlog](docs/MAIN_VALIDATION_BACKLOG.md) · [Changelog](CHANGELOG.md)
- **Community:** [Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security Policy](SECURITY.md) · [Support](SUPPORT.md)

MIT License · © 2026 Alif Akbar and contributors.
