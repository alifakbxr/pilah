# PILAH Security & Threat Model Review

**Date:** December 14, 2026  
**Auditor:** Principal Performance & Runtime Systems Engineer  
**Scope:** Security posture, trust boundaries, command injection prevention, and privacy enforcement.

---

## 1. Threat Model & Trust Boundaries

PILAH operates as an intermediary optimization harness between the **Google Antigravity Host** and the **Local Operating System**.

```
+-------------------------------------------------------------------------+
| UNTRUSTED EXTERNAL DOMAIN: User-Provided Repositories, Third-Party Code |
+-------------------------------------------------------------------------+
                                    │
                                    ▼
+─────────────────────────────────────────────────────────────────────────+
| TRUST BOUNDARY 1: Workspace Authorization (src/security.mjs)            |
| - Resolves realpath, prevents symlink escapes                           |
| - Verifies project markers or IDE trust db                              |
| - Rejects protected roots (/, /home, /etc, /usr)                        |
+─────────────────────────────────────────────────────────────────────────+
                                    │
                                    ▼
+─────────────────────────────────────────────────────────────────────────+
| TRUST BOUNDARY 2: Hook Payload Handling (scripts/hook.mjs, file-hook)   |
| - Stdin maxBuffer capped at 256KB (prevents memory exhaustion)           |
| - Command metacharacter sanitizer (rejects `;&|><$`)                     |
| - Safe JSON serialization with atomic temp files (0o600 permissions)    |
+─────────────────────────────────────────────────────────────────────────+
                                    │
                                    ▼
+─────────────────────────────────────────────────────────────────────────+
| TRUST BOUNDARY 3: MCP Protocol & Local SQLite (src/mcp.mjs, storage.mjs)|
| - JSON-RPC over stdin/stdout                                            |
| - Zero external network calls (pure local computation)                  |
| - Database stored in ~/.config/pilah/data with 0o700 directory mode     |
+─────────────────────────────────────────────────────────────────────────+
```

---

## 2. Key Security Controls & Audit Findings

### A. Command Injection Defense in PreToolUse
- **Mechanism:** In `scripts/hook.mjs`, `maybeBuildAutoFilterOverwrite` inspects `CommandLine` before wrapping it with the filter pipe.
- **Rule:** If the command contains any shell metacharacters (`[\r\n|;&<>\x60$]`) or exceeds 600 characters, it is **immediately rejected** and allowed to execute natively without modification.
- **Audit Verdict:** **PASS.** Prevents arbitrary command chaining and subshell escapes.

### B. Workspace Boundary & Path Traversal
- **Mechanism:** In `src/security.mjs`, `requireAuthorizedWorkspace` normalizes and realpaths all paths. It checks against `isProtectedRoot()` to ensure an agent cannot point PILAH at system directories (`/etc`, `/usr`, `/var`) or the user's home root (`/home/user`).
- **Audit Verdict:** **PASS.** Path traversal and symlink escapes fail closed.

### C. Data Privacy & Secret Redaction
- **Mechanism:** PILAH's SQLite database (`pilah.sqlite`) records only file paths, tool names, and exit codes. It **never stores** user prompts, file content, API keys, or raw terminal outputs.
- **Audit Verdict:** **PASS.** Complies with enterprise zero-retention guidelines.
