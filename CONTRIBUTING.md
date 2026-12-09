# Contributing to PILAH

Thank you for contributing to PILAH. Contributions to bug fixes, performance optimizations, test coverage, and documentation improvements are welcome. Please read our [Code of Conduct](CODE_OF_CONDUCT.md) before participating.

---

## Getting Started

PILAH requires **Node.js >= 22.13.0** and has **zero external runtime dependencies**.

1. Fork the repository on GitHub.
2. Clone your fork locally:
   ```bash
   git clone https://github.com/alifakbxr/pilah.git
   cd pilah
   ```
3. Verify your environment:
   ```bash
   node --version
   npm run check
   ```

---

## Running Verification & Tests

PILAH maintains strict automated verification gates. Before submitting any changes, ensure all checks pass:

- **Full Check (Syntax + Test Suite):**
  ```bash
  npm run check
  ```
- **Syntax Validation:**
  ```bash
  npm run syntax
  ```
- **MCP Protocol Contract Suite:**
  ```bash
  npm run mcp:check
  ```
- **Skill Routing Benchmark:**
  ```bash
  npm run benchmark:skills
  ```
- **Release Structure & Contract Validation:**
  ```bash
  node scripts/check-release.mjs
  ```
- **Antigravity Plugin Validation:**
  ```bash
  agy plugin validate --strict .
  ```

---

## Development Standards

1. **Zero External Dependencies:** Do not add entries to `dependencies` in `package.json`. Use native Node.js built-ins (`node:fs`, `node:path`, `node:crypto`, `node:sqlite`, `node:child_process`).
2. **Native-First Design:** Features should support direct native agent work first. Do not add mandatory MCP calls where native tools suffice.
3. **Fail-Closed Security:** All file system operations must respect workspace boundaries, check for symlinks (`lstatSync`), and reject path traversal attempts.
4. **Documentation Accuracy:** Keep documentation clear, concise, and truthful to the actual implementation. Do not make unmeasured performance claims.
5. **English-First:** Keep code comments, CLI help text, tool descriptions, and documentation in English.

---

## Submitting Pull Requests

1. Create a focused branch from `main`:
   ```bash
   git switch -c fix/short-description
   ```
2. Make your minimal, incremental changes with focused tests.
3. Ensure `npm run check` and `node scripts/check-release.mjs` pass cleanly with zero warnings.
4. Open a pull request against `main` explaining the problem, the solution, and the verification evidence.

For security vulnerabilities, please refer to [SECURITY.md](SECURITY.md) rather than opening a public issue.
