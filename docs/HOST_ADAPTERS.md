# PILAH Host Adapters Guide

**Version:** 1.5.0  

---

## Supported Host Surfaces

PILAH provides adapters for multiple development environments:

1. **Antigravity App & CLI Plugin:**
   - Package manifest: `plugin.json`
   - Hooks: `hooks.json` (`SessionStart`, `PreInvocation`, `PreToolUse`, `PostToolUse`, `Stop`)
   - Statusline: `scripts/statusline.mjs` (`statusLine.command`)
2. **Agent Client Protocol (ACP) & IDE Extensions:**
   - Transport: Stdio RPC server (`agy acp`)
   - Schema: Minimal dual-era stdio protocol (`2026-07-28` + legacy `2024-10-07`..`2025-11-25`)
3. **External CLI Adapters (Claude Code / Codex / Gemini CLI):**
   - Direct CLI pipeline via `node scripts/pilah.mjs` supporting `inspect`, `skeleton --distill`, `filter --mask-history`, `managed-agent`.
