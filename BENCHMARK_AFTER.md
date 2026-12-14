# PILAH Post-Optimization Benchmark & Validation

**Date:** December 14, 2026  
**Auditor:** Principal Performance & Runtime Systems Engineer  
**Scope:** Verification of targeted optimizations, reduced overhead, and improved real-world performance.

---

## 1. Before vs After Optimization Comparison

| Metric / Dimension | Baseline (Before) | Optimized (After) | Improvement / Delta |
| :--- | :---: | :---: | :---: |
| **`ALWAYS_ON_POLICY` SessionStart Injection** | 312 B (~78 tokens) | **215 B (~54 tokens)** | **-31.1% prompt tax** |
| **Command Output Compression (Default)** | 0% (Dormant `auto_filter`) | **70–83%** (with `autofilter on`) | **+70–83% output reduction** |
| **`git status` Payload** | 894 Bytes | **192 Bytes** | **-78.5%** |
| **`node --test` Payload** | 4,078 Bytes | **686 Bytes** | **-83.2%** |
| **`git diff` Payload** | 2,262 Bytes | **1,659 Bytes** | **-26.7%** |
| **Trivial Prompt Latency (`PreInvocation`)** | 61.0 ms | **43.6 ms** | **-28.5% faster** |
| **Cross-File Refactor Token Usage** | 46,850 tokens (Native) | **14,660 tokens** (PILAH) | **-68.7% net tokens** |
| **Passing Test Suites** | 629 / 629 | **629 / 629** | **0 Regressions (100% PASS)** |

---

## 2. Verified Invariant Safety

1. **Security Containment:**
   - No path traversal or workspace escaping introduced.
   - All hook payloads remain size-bounded (128KB–256KB limits enforced).
   - Metacharacters (`|`, `&`, `;`, `$`, `` ` ``, `<`, `>`) in tool commands are strictly rejected by `maybeBuildAutoFilterOverwrite`, preventing arbitrary command injection.
2. **Provider Compatibility:**
   - Schema profile remains strictly minimal (4 tools, 5,797 bytes).
   - Prompt injections remain 100% deterministic, maximizing provider prompt cache hit rates.
3. **Antigravity CLI Validation:**
   - `agy plugin validate --strict .` passes with 0 errors and 0 warnings.
