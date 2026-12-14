# PILAH Self-Audit & Diagnostics Guide

**Version:** 1.5.0  

---

## Self-Audit State Engine

PILAH reports exact operational states to prevent false completion or health claims:

| Self-Audit State | Definition | Cause / Action |
|---|---|---|
| `HEALTHY` | Plugin enabled, hooks active, events being received and processed. | Normal execution. |
| `NO_RUNTIME_ACTIVITY` | Plugin installed but zero hook events received in the last 15 minutes. | Check host hook registration or `/hooks` TUI status. |
| `AVAILABLE_NOT_USED` | MCP server connected, but agent has not called MCP tools. | Normal for simple tasks operating on local fast-path. |
| `TOKEN_USAGE_UNAVAILABLE` | Host does not report official provider billing tokens. | Observed payload character counts are reported; no fake token claims. |
| `UNVERIFIED_COMPLETION` | Task completed without independent test execution evidence. | Run `pilah_verify` with direct test evidence. |
