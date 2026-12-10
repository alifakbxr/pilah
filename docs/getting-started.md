# Getting Started with PILAH

PILAH is a native-first engineering intelligence harness and Model Context Protocol (MCP) server for Google Antigravity. It equips AI coding agents with incremental code graphs, change blast-radius analysis, deterministic output compression, and revision-bound verification while maintaining zero external runtime dependencies.

---

## Prerequisites

- **Node.js:** `>= 22.13.0` (LTS or current recommended)
- **Host Environment:** Google Antigravity (IDE, Desktop, or CLI `agy`) on Linux, macOS, or Windows
- **Dependencies:** None. Built entirely on native Node.js APIs (`node:fs`, `node:path`, `node:crypto`, `node:sqlite`).

---

## Installation

### Option 1: Global CLI (Recommended for Terminal & Tooling)

Install the `@aliip/pilah` package globally via npm:

```bash
npm install -g @aliip/pilah
```

Verify your installation:

```bash
pilah doctor
```

### Option 2: Antigravity CLI Plugin

If you use the Antigravity CLI (`agy`), install PILAH directly into your active profile:

```bash
agy plugin install @aliip/pilah
```

Or install from GitHub source:

```bash
agy plugin install github:alifakbxr/pilah
```

### Option 3: Antigravity IDE / Desktop GUI

1. Open **Settings** (`Ctrl+,` or `Cmd+,`).
2. Navigate to **Customizations** → **Plugins**.
3. Click **Add Plugin** and enter `@aliip/pilah`.

### Option 4: Local Source Checkout

Clone the repository and link it locally:

```bash
git clone https://github.com/alifakbxr/pilah.git
cd pilah
npm link
pilah doctor
```

---

## Initial Setup & Workspace Trust

PILAH operates under a strict, fail-closed security boundary. To protect your private files, PILAH tools will not index or inspect any directory until you explicitly authorize it.

### Authorize Your Project

Run `pilah allow` with the absolute path to your repository:

```bash
pilah allow /path/to/your/project
```

To view current trust status and configuration:

```bash
pilah doctor
```

To revoke access when finished:

```bash
pilah revoke /path/to/your/project
```

---

## Opening the MCP App Dashboard

PILAH includes an interactive MCP App Dashboard (`ui://pilah/app.html`) built for Google Antigravity:

1. In Antigravity chat, open the side-pane or UI App panel.
2. Select **PILAH Dashboard** (`ui://pilah/app.html`).
3. View real-time operating status, project context rules, active skills, activity logs, and performance metrics.

---

## First Task Walkthrough

PILAH follows a **native-first** operating model:

1. **Clear, localized edits stay native:** For simple tasks (single-file fixes, small refactors), the agent uses standard native tools (`read_file`, `edit_file`, `run_command`) without invoking PILAH.
2. **Cross-file uncertainty triggers PILAH:** When an agent modifies a shared module, core utility, or interface, it calls `pilah_impact` to compute exact depth-1 direct importers and potential blast radius before writing code.
3. **Verification before completion:** When finishing multi-step tasks, `pilah_verify` evaluates structured test reports (JUnit XML, TAP, or test exit codes) to confirm no regressions were introduced.

### Example Agent Interaction

In Antigravity chat, prompt your agent naturally:

```text
"Inspect the blast radius of modifying src/storage.mjs before making changes."
```

The agent automatically calls `pilah_impact`:
```json
{
  "workspace": "/path/to/your/project",
  "changed": ["src/storage.mjs"],
  "depth": 2
}
```
PILAH returns bounded direct importers, dependent test files, and static uncertainty metrics without loading entire file contents into the context window.

---

## Next Steps

- Consult [Configuration](configuration.md) to set up the CLI statusline, environment variables, and hook modes.
- Consult [Architecture](architecture.md) for details on the incremental SQLite graph, output filter, and MCP schema contracts.
