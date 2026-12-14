# Security Policy

## Scope and supported versions

PILAH is actively developed on `main`. Security fixes are prioritized for the current maintained source and latest published release where applicable. Older versions are not guaranteed security updates. Check [releases](https://github.com/alifakbxr/pilah/releases) before relying on a version; source availability is not proof of registry publication or security acceptance.

See [Architecture & System Design](docs/architecture.md#4-security-trust--sandbox-boundaries) for details on workspace authorization, local storage, path traversal defense, and sandbox boundaries.

## Security Boundaries in PILAH 1.5.0

- **Workspace Authorization:** Fail-closed allowlist (`pilah allow` / `pilah revoke`); protected plugin directories cannot be authorized, and revoked workspaces stay denied even when IDE trust exists.
- **Path & Symlink Defense:** Canonical realpath resolution rejects `../` traversal, absolute escapes, and symlinked targets (`src/path-guard.mjs`).
- **Session Isolation & Data Minimization:** Runtime state is isolated per conversation hash (`runtime-sessions/<sha256>.json`) under user-private `0o600`/`0o700` storage. Raw prompts and secrets are never persisted or exported.
- **Local-First / Zero Telemetry:** Zero external runtime dependencies and zero outbound network calls.
- **MCP App Iframe Hardening (`ui://pilah/status.html`):** Enforces `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';`, escapes all rendered values, validates `ev.source === window.parent` and `jsonrpc === '2.0'`, restricts host style overrides to `--*` custom properties, and caps resource payload size under 8 KiB.
- **Known Limitations:** PILAH is not a host-level OS sandbox; independent external F01–F18 application security acceptance (`#188`) remains a separate release gate.

## Reporting a vulnerability

Do not open public issues or pull requests containing vulnerability details, exploit code, private logs, credentials, or user data.

1. Visit [Security advisories](https://github.com/alifakbxr/pilah/security/advisories). If **Report a vulnerability** is available, submit a private report there.
2. If private vulnerability reporting is unavailable, request a private security contact through a minimal [GitHub issue](https://github.com/alifakbxr/pilah/issues/new) without disclosing vulnerability details, or use a private contact method published on the [maintainer's profile](https://github.com/alifakbxr).
3. Provide the affected version/commit, OS and runtime, minimal safe reproduction, impact, and suggested mitigation if known. Redact logs and use synthetic data.

Please coordinate disclosure with maintainers and allow reasonable time to investigate and remediate. Response times depend on maintainer availability; no guaranteed SLA is offered.

## Security research

Test only systems and workspaces you own or have explicit authorization to test. Avoid accessing other people's data, disrupting services, or modifying production environments. Rotate any exposed credentials immediately.
