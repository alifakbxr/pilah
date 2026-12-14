# PILAH Security Boundaries Guide

**Version:** 1.5.0  

---

## Core Security Invariants

1. **Workspace Authorization (`requireAuthorizedWorkspace`):** Strict path validation against `allowed-workspaces.json`. Rejects directory traversal (`..`), symlink escapes, and unauthorized directories.
2. **Secret Redaction (`redact`):** Strips API keys (`ghp_`, `sk-`, `AIza`), OAuth tokens, private keys, and passwords before storing or returning context.
3. **Atomic File Creation:** SQLite databases and Tee raw outputs are created with POSIX mode `0o600` and atomic file write patterns.
4. **Destructive Command Gate:** Hard blocks destructive database/git operations (`migrate:fresh`, `db:wipe`, `git push --force`).
5. **Zero Outbound Network Requests:** 100% offline local execution.
