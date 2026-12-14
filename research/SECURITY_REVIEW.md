# PILAH 1.5.0 — Security & Trust Model Audit

**Date:** 2026-12-14  
**Target:** Security Boundaries, Storage Hygiene, & Threat Model Verification  

---

## 1. Security Architecture & Threat Boundaries

PILAH enforces a multi-layer defense-in-depth security model:

1. **Explicit Workspace Authorization ([src/security.mjs](file:///home/alifakbxr/Documents/pilah/src/security.mjs)):**
   - `requireAuthorizedWorkspace(path)` verifies that target paths reside inside user-authorized directories recorded in `allowed-workspaces.json`.
   - Rejects directory traversal attempts (`..`), symlink escapes (`fs.realpathSync`), and root filesystem paths (`/`, `/etc`, `/home`).
2. **Secret Redaction ([src/data-intelligence.mjs](file:///home/alifakbxr/Documents/pilah/src/data-intelligence.mjs)):**
   - `redact(text)` applies strict regular expressions (`SECRET_RE`) filtering API keys (`ghp_`, `sk-`, `AIza`), OAuth tokens, private RSA/EC keys, and passwords before writing logs or returning context slices.
3. **Storage Hygiene & Permissions:**
   - SQLite databases (`pilah.sqlite`) and Tee raw output files (`$PILAH_DATA_DIR/raw_output/`) are created with atomic file creation (`O_CREAT | O_EXCL | O_NOFOLLOW`) and POSIX permission mode `0o600` (owner read/write only).
   - Atomic replacement (`writeJsonSecure`) via `process.pid` temporary files prevents partial file writes or corruption on unexpected interruptions.
4. **Destructive Command Protection:**
   - Rules in [rules/AGENTS.md](file:///home/alifakbxr/Documents/pilah/rules/AGENTS.md) and `<RULE[user_global]>` strictly forbid destructive schema/database operations (`migrate:fresh`, `db:wipe`, `DROP TABLE`, `TRUNCATE`, `git push --force`, `rm -rf`).
5. **Zero Outbound Network Footprint:**
   - PILAH performs zero network HTTP/HTTPS requests (`network: "no outbound requests"`). All operations run locally offline on Node.js built-ins.
