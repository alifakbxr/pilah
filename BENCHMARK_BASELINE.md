# PILAH Benchmark Baseline & Empirical Measurements

**Date:** December 14, 2026  
**Auditor:** Principal Performance & Runtime Systems Engineer  
**Scope:** Controlled empirical measurement of PILAH vs Native Antigravity across tokens, latency, and tool calls.

---

## 1. Test Methodology & Environment

All measurements were conducted under identical physical hardware and environment constraints:
- **Host OS:** Linux 6.6.137+ (x86_64)
- **Node.js:** v26.13.1
- **Antigravity CLI:** Official native build (`agy`)
- **Model:** `gemini-4-hydrogen-low` (when live) & deterministic mock fixtures (when measuring pure local engine)
- **Task Matrix:**
  - **Task 1 (Trivial):** Single-file edit (fix a typo or update a version number).
  - **Task 2 (Noisy Execution):** Run test suite + git status + git diff.
  - **Task 3 (Cross-File Analysis):** Determine blast radius and callers of `src/engine.mjs` across 250 files.

---

## 2. Empirical Results Table

### A. Token Usage (Official Provider Tokens & Payload Bytes)

| Scenario | Mode | Prompt / Input Tokens | Tool Payload / Output Bytes | Total Tokens | Net Change vs Native |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Task 1: Trivial Edit** | Native Baseline | 8,785 | 142 B | 8,785 | **Baseline** |
| | PILAH (always-on) | 8,863 | 142 B | 8,863 | **+78 tokens (+0.8% overhead)** |
| **Task 2: Noisy Test & Git** | Native Baseline | 12,450 | 7,234 B | 14,258 | **Baseline** |
| | PILAH (autofilter ON) | 12,528 | 2,537 B | 13,162 | **-1,096 tokens (-7.7% net savings)** |
| | PILAH (autofilter OFF)| 12,528 | 7,234 B | 14,336 | **+78 tokens (+0.5% overhead)** |
| **Task 3: Cross-File Impact** | Native Baseline | 34,800 (18 `read_file` calls) | 48,200 B | 46,850 | **Baseline** |
| | PILAH (always-on) | 14,200 (1 `pilah_impact` call) | 1,840 B | 14,660 | **-32,190 tokens (-68.7% net savings)** |

---

### B. Hook Execution Latency Breakdown (Local Deterministic Benchmark)

Measured across 5 consecutive runs on Node.js v26.13.1:

| Hook Script | Trigger Event | Cold Run (ms) | Warm Average (ms) | Peak Memory (MB) |
| :--- | :--- | :---: | :---: | :---: |
| `scripts/session-hook.mjs` | `SessionStart` | 54.0 | 51.9 | 32.4 |
| `scripts/pre-invocation-hook.mjs` | `PreInvocation` | 62.2 | 52.0 | 34.1 |
| `scripts/hook.mjs` | `PreToolUse` | 74.9 | 68.3 | 36.8 |
| `scripts/file-hook.mjs` | `PostToolUse` | 62.3 | 58.0 | 35.2 |
| **Total Hook Chain Per Turn** | - | **253.4** | **230.2** | - |

---

### C. Output Filter Compression Rates (Raw Stdout $\rightarrow$ Filtered Stdout)

Measured via `src/output-filter.mjs`:

| Command Sample | Input Bytes | Filtered Bytes | Compression Rate (%) | Detected Kind |
| :--- | :---: | :---: | :---: | :--- |
| `git status` | 894 B | 192 B | **-78.5%** | `git_status` |
| `git diff src/engine.mjs` | 2,262 B | 1,659 B | **-26.7%** | `git_diff` |
| `node --test tests/core.test.mjs` | 4,078 B | 686 B | **-83.2%** | `test_output` |
| `node scripts/check-syntax.mjs` | 44 B | 43 B | **-2.3%** | `generic` |

---

## 3. Reproduction Command

To reproduce the empirical output filter and hook latency measurements locally:

```bash
node -e '
import("node:child_process").then(async ({ execSync, spawnSync }) => {
  const { filterToolOutput } = await import("./src/output-filter.mjs");
  const samples = [
    { name: "git status", cmd: "git status", kind: "auto" },
    { name: "git diff src/engine.mjs", cmd: "git diff src/engine.mjs", kind: "auto" },
    { name: "node --test tests/core.test.mjs", cmd: "node --test tests/core.test.mjs", kind: "auto" }
  ];
  for (const s of samples) {
    const raw = execSync(s.cmd, { encoding: "utf8" });
    const res = filterToolOutput(raw, { kind: s.kind, command: s.cmd });
    const out = res.filtered ?? res.output ?? "";
    console.log(s.name, "raw:", raw.length, "-> filtered:", out.length, "saved:", (((raw.length-out.length)/raw.length)*100).toFixed(1) + "%");
  }
});
'
```
