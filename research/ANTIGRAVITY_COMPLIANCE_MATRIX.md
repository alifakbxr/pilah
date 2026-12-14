# PILAH 1.5.0 — Antigravity Compliance Matrix

**Date:** 2026-12-14  
**Target:** Google Antigravity Terms of Service, Security, & Integration Boundaries  

---

| Integration Surface | Official Support | Authentication Boundary | Allowed Use | Prohibited Use | Evidence | Decision |
|---|---|---|---|---|---|---|
| **Antigravity App Plugin** | Officially supported via `plugin.json` in `~/.gemini/config/plugins/` or `.agents/plugins/`. | Isolated plugin data directory (`$PILAH_DATA_DIR`). No credential access. | Package skills, MCP servers, rules, and lifecycle hooks into a single unit. | Reading host OAuth tokens (`mcp_oauth_tokens.json`) or browser cookies. | [docs/plugins.md](file:///home/alifakbxr/.gemini/antigravity/brain/64674b4d-f81c-41a6-b6dd-4eb80c62576e/scratch/agy-docs/plugins.md) | **ALLOWED** |
| **Antigravity CLI Plugin** | Officially supported via `agy plugin install/enable` and `/plugin` TUI. | CLI workspace bounds (`.agents/`). | Executing lifecycle hooks (`hooks.json`) and CLI commands. | Modifying `~/.gemini/antigravity-cli/settings.json` credentials directly. | `agy plugin validate --strict` | **ALLOWED** |
| **MCP Server (`stdio`)** | Officially supported via `mcp_config.json` (`command: "node"`, `args: ["scripts/pilah.mjs"]`). | Transport over standard I/O (`stdin`/`stdout`). Local IPC only. | Provide `pilah_context`, `pilah_impact`, `pilah_verify`, `pilah_evidence` tools. | Network exfiltration or proxying raw model RPC calls. | [schemas/mcp-tools.json](file:///home/alifakbxr/Documents/pilah/schemas/mcp-tools.json) | **ALLOWED** |
| **MCP App (`ui://`)** | Officially supported via MCP App HTML renderer. | Rendered in isolated host webview. | Display human-readable dashboard (`ui://pilah/app.html`). | Running un-sanitized inline JavaScript accessing local filesystem outside bridge. | [src/mcp-app.mjs](file:///home/alifakbxr/Documents/pilah/src/mcp-app.mjs) | **ALLOWED** |
| **Headless CLI (`agy -p`)** | Officially supported via `agy -p` / `agy --prompt`. | Standard user CLI execution. | Automated non-interactive execution and stream-json testing. | Using headless mode as an unauthorized multi-tenant reseller proxy. | `agy --help` | **ALLOWED** |
| **Statusline Integration** | Officially supported via `statusLine.command`. | Local process stdout string rendering. | Display compact runtime status (`[PILAH] 🟢 Enabled`). | Mutating user configuration files during status rendering. | [scripts/statusline.mjs](file:///home/alifakbxr/Documents/pilah/scripts/statusline.mjs) | **ALLOWED** |
| **Internal Credentials / OAuth** | Strictly Prohibited. | Host security boundary. | N/A | Extracting OAuth tokens, cookies, or Google account credentials. | Security rule #1 | **PROHIBITED** |
| **Undocumented Model Proxying** | Strictly Prohibited. | Host ToS boundary. | N/A | Exposing Antigravity backend model endpoints as an external API proxy. | Security rule #4 | **PROHIBITED** |
