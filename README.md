# PILAH

**Project Intelligence, Logic, Analysis & Handoffs** — native-first code intelligence for Google Antigravity.

PILAH helps an agent understand a codebase, scope change impact and plan verification without replacing the host's native tools. It does not edit your project, execute tests or switch models on its own.

**Version 1.3.2 — current source baseline.** The prior stable baseline passed **3/3** Node 24 OS jobs; the 1.3.0 implementation and Agent Harness P0/P1 merges passed the **9-job** Node 22/24/26.13.1 × Ubuntu/macOS/Windows matrix, and the `v1.3.1` release (`80657f2`) passed main-push CI. The latest local verification passes **576/576 local checks**, **22/22 integrity benchmark checks**, a **6/6** dual-era MCP stdio contract (`npm run mcp:check`), zero findings from strict plugin validation, and live `agy` CLI `1.5.25` H01–H08 & D6-01–D6-07 checks. `@aliip/pilah@1.3.1` (`latest`, `stable`) on npmjs and `@alifakbxr/pilah@1.3.1` on GitHub Packages are the latest manually published registry packages; controlled 5-pair Native/PILAH A/B benchmarks and independent F01–F18 acceptance remain pending. See [status](BUILD_STATUS.md) for evidence boundaries and release gates.

[Getting started](#quick-start) · [Documentation](docs/README.md) · [Changelog](CHANGELOG.md) · [License](LICENSE)

## Quick start

### 1. Install the CLI

The latest npmjs publication is `@aliip/pilah@1.3.1`. Check the live registry version before installing:

```sh
npm view @aliip/pilah version --registry=https://registry.npmjs.org/
npm install -g @aliip/pilah@1.3.1
pilah doctor
```

Installing the npm package gives you the PILAH CLI. It is separate from registering the Antigravity plugin.

### 2. Install the Antigravity plugin

Install the registry package through the Antigravity CLI:

```sh
agy plugin install @aliip/pilah
agy plugin list --json
```

Or install the current source from GitHub (v1.3.2):

```sh
agy plugin install github:alifakbxr/pilah
```

For local development, clone the repository and install the checkout:

```sh
git clone https://github.com/alifakbxr/pilah.git
cd pilah
agy plugin install .
agy plugin validate --strict .
agy plugin list --json
node scripts/pilah.mjs doctor
npm run mcp:check
npm run benchmark:context
npm run check
node scripts/check-release.mjs
```

Where supported by your Antigravity version, the plugin can also be added from **Settings → Customizations → Add Plugin** using `@aliip/pilah` or the repository URL. Menu labels and remote-source support can vary by host version.

**Version distinction:** GitHub `main` is at source version `1.3.2` (`v1.3.2`); the latest manually published registry packages are npmjs (`@aliip/pilah@1.3.1`, `latest` / `stable`) and GitHub Packages (`@alifakbxr/pilah@1.3.1`). Manual registry publication does not replace independent F01–F18 acceptance or a controlled 5-pair A/B benchmark.

An installed plugin or successful CLI preflight is not proof the IDE has loaded and selected its MCP tools; use the [host validation runbook](docs/HOST_VALIDATION.md).

## Four MCP tools

| Tool | Use only when | Output |
| --- | --- | --- |
| `pilah_context` | Project ownership or symbols are unclear | Bounded local source and dependency context |
| `pilah_impact` | A proposed edit may affect other files | Static impact candidates and relevant test suggestions |
| `pilah_verify` | Acceptance needs to be structured | Given/When/Then plans, not automatically executed tests |
| `pilah_evidence` | A result or checkpoint needs recording | Revision-scoped evidence, task continuity checkpoints, and recovery notes |

All four tools use lazy discovery. Antigravity caches each schema and loads it only when needed; invoke the discovered tool through `call_mcp_tool` with its exact server and tool names. **Native-first:** simple, well-scoped work should not require a PILAH tool call. See the [MCP contracts](docs/CONTRACTS.md) and [native-first workflow](docs/NATIVE_FIRST_WORKFLOW.md).

Example scoped verification request:

```json
{
  "workspace": "/path/to/project",
  "operation": "plan",
  "criteria": [
    {
      "id": "prevent-duplicate-order",
      "given": "An order is finalized",
      "when": "A duplicate payment request arrives",
      "then": "Reject the request with HTTP 409",
      "evidence_type": "integration",
      "negative": true
    }
  ]
}
```

Evidence remains `not_tested` until an actual native test provides valid provenance. Static impact results are not runtime guarantees.

## CLI reference

Run commands as `node scripts/pilah.mjs <command>` in a checkout, or use `pilah <command>` after global installation.

```sh
node scripts/pilah.mjs help
node scripts/pilah.mjs doctor
node scripts/pilah.mjs mode status
node scripts/pilah.mjs mode on-demand
node scripts/pilah.mjs mode always-on
node scripts/pilah.mjs toggle
node scripts/pilah.mjs compact on
node scripts/pilah.mjs autotrust active-only
node scripts/pilah.mjs allow /path/to/project
node scripts/pilah.mjs revoke /path/to/project
node scripts/pilah.mjs inspect /path/to/project
node scripts/pilah.mjs impact /path/to/project src/index.js
node scripts/pilah.mjs tokens --limit 5 --json
```

Grant workspace access explicitly. **On-Demand** is the fresh-install default. **Always-On** is an explicit opt-in that injects a short native-first policy at session start and enables high-confidence Skill hints before model invocations; it does not auto-call MCP tools or bypass workspace authorization. Check the mode with `node scripts/pilah.mjs mode status`. Token diagnostics are not provider billing and cannot independently establish savings; use the [headless audit guide](docs/HEADLESS_CAPTURE_AUDIT.md) for captured A/B runs.

## Documentation

- [Documentation index](docs/README.md) and [architecture](docs/ARCHITECTURE.md)
- [Agent Skills discovery](docs/SKILL_DISCOVERY.md) and [task continuity guides](docs/TASK_CONTINUITY_PHASE_0.md)
- [Compatibility](docs/COMPATIBILITY.md) and [security model](docs/SECURITY.md)
- [Contribution guide](CONTRIBUTING.md), [Code of Conduct](CODE_OF_CONDUCT.md), [Security Policy](SECURITY.md), and [Support](SUPPORT.md)
- [Source CI status](BUILD_STATUS.md), [release process](docs/RELEASE.md), and [release authorization](docs/RELEASE_AUTHORIZATION.md)
- [External validation backlog](docs/MAIN_VALIDATION_BACKLOG.md) and [changelog](CHANGELOG.md)

PILAH is MIT licensed. © 2026 Alif Akbar and contributors.
