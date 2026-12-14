# Benchmark Methodology & Performance Evaluation

This document outlines the evaluation framework, measurement methodology, workload definitions, and reproducible verification steps used to benchmark PILAH 1.5.0.

PILAH adheres to strict scientific and engineering rigor:
- **Zero Fabricated Metrics:** Every metric in this document is derived from actual, reproducible execution of the benchmark suite.
- **Invariant Preservation:** Token reductions are rejected if any code syntax, security directive, or error assertion is compromised.
- **Explicit Metric Separation:** Local deterministic token estimates (`ceil(chars/4)`) are explicitly differentiated from official Google Antigravity host billing usage.

---

## 1. Measurement Methodology

### Token Estimation Formula
In the absence of a live host billing stream, character-to-token projection uses the standard deterministic heuristic:

$$\text{Tokens}_{\text{est}} = \left\lceil \frac{\text{Characters}}{4} \right\rceil$$

Where $\text{Characters}$ is the UTF-8 byte/character length of the payload.

### Invariant Quality Checks
Every benchmark test validates a set of non-negotiable assertions:
1. `fatal_error_preserved`: All compilation errors, stack traces, and test assertion failures must remain visible in optimized output.
2. `code_verbatim_preserved`: Code blocks, paths, and inline commands must match character-for-character.
3. `zero_silent_loss`: Any truncation must include explicit omitted item counts and Tee raw recovery identifiers.
4. `fast_local_execution`: Local filter and analysis passes complete in milliseconds (< 4ms across tested fixtures) to avoid turn latency.

---

## 2. Workload Definitions & Measured Results

The benchmark suite (`benchmarks/optimization-suite.mjs`) measures 12 representative developer workloads:

| ID | Workload | Layer | Baseline Tokens | Optimized Tokens | Reduction % | Latency | Invariants Preserved |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **W01** | `test_output_reduction` | Layer B | 1,479 | 65 | **95.7%** | 2.42ms | Yes (failures kept) |
| **W02** | `git_log_reduction` | Layer B | 1,577 | 317 | **79.9%** | 0.27ms | Yes (hashes kept) |
| **W03** | `file_listing_reduction` | Layer B | 655 | 50 | **92.4%** | 0.40ms | Yes (histogram kept) |
| **W04** | `git_status_reduction` | Layer B | 243 | 36 | **85.5%** | 0.24ms | Yes (modified files kept) |
| **W05** | `build_log_reduction` | Layer B | 563 | 36 | **93.7%** | 0.39ms | Yes (syntax errors kept) |
| **W06** | `search_output_reduction`| Layer B | 838 | 118 | **85.9%** | 0.30ms | Yes (file matches kept) |
| **W07** | `package_meta_reduction` | Layer B | 246 | 62 | **74.8%** | 0.37ms | Yes (versions kept) |
| **W08** | `semantic_instruction` | Layer A | 159 | 92 | **42.0%** | 0.77ms | Yes (code/rules verbatim) |
| **W09** | `context_deduplication` | Layer C | 1,885 | 810 | **57.0%** | 0.16ms | Yes (SHA-256 refs kept) |
| **W10** | `targeted_slices` | Layer C | 6,399 | 154 | **97.6%** | 1.66ms | Yes (symbols intact) |
| **W11** | `subagent_tax_avoid` | Layer D | 26,800 | 9,200 | **65.7%** | 0.22ms | Yes (work completed) |
| **W12** | `compact_continuity` | Layer E | 1,928 | 86 | **95.6%** | 3.17ms | Yes (goals/tests kept) |
| **ALL**| **Weighted Aggregate** | **All** | **42,772** | **11,026** | **74.2%** | **< 12ms total** | **100% Invariants Preserved** |

### Key Performance Highlights
- **Targeted Slicing (97.6%):** Reading a 10–20 line slice (exact `11` lines + header) from a multi-hundred-line source module (`480` lines / `25,595` chars) achieves nearly 98% payload reduction vs reading the full file.
- **Test Output (95.7%):** Collapsing thousands of lines of passing Vitest/Jest output while preserving failing assertions drops test output tokens by over 95%.
- **Compact Continuity (95.6%):** Distilling historic turn logs into a structured Tier 1 & 2 continuity packet preserves full context across `/compact` events with 95.6% fewer tokens.

---

## 3. How to Reproduce

To independently execute and verify the benchmark measurements on any POSIX or Windows machine:

```bash
# 1. Clone repository and navigate to root
cd pilah

# 2. Run the executable optimization benchmark suite
node benchmarks/optimization-suite.mjs

# 3. Export raw JSON benchmark report
node benchmarks/optimization-suite.mjs > benchmarks/optimization-baseline-report.json

# 4. Verify test assertions and invariant gates
node --test tests/deep_optimization.test.mjs
```

---

## 4. Honest Engineering Limitations

1. **Local Heuristic vs Official Billing:** These benchmarks compute payload characters and estimate tokens deterministically using `ceil(chars / 4)`. Official model billing tokens reported by Google Antigravity depend on model tokenizers (e.g. Gemini SentencePiece) and internal provider caching.
2. **Task Specificity:** Slicing reductions (97.6%) apply when inspecting specific functions in large files; tasks requiring full whole-file context (e.g. whole-file formatters) inherently require reading the complete file.
3. **Lossless Output Recovery:** Layer B reductions achieve >90% savings because redundant passing data is summarized. If an agent requires full verbatim passing logs, it must invoke `pilah filter --raw <id>`.
4. **Live `agy -p` A/B Verification (`agy 1.5.30`, `gemini-4-hydrogen-low`, `--effort low`, 3 counterbalanced pairs):**
   - Executed 6 live runs (`native` r1–r3 vs `pilah-always-on` r1–r3) on a read-only cross-file symbol discovery prompt: all 6 returned `status: "SUCCESS"` with exact ground-truth JSON (`acceptance_passed: 1/1`) and official `usage` (`official_usage_complete: true`).
   - Observed `attempt_official_tokens`: `native` median `8,785` (`min: 6,153`, `max: 54,942`; duration median `21.87s`), `pilah-always-on` median `51,705` (`min: 10,641`, `max: 54,605`; duration median `19.78s`). Because `mcp_tool_events` was `0` on unprompted low-effort runs and provider `cache_read_tokens` varied (`45,980`–`193,194`), no causal token-savings claim is inferred from these 3 pairs.
   - `benchmarks/ab-evaluate.mjs` reported `comparability.ready: false` (`denied_actions_not_reported` in `agy 1.5.30` `stream-json` terminal output, plus `environment_equivalence_verified: false`).
   - A separate live MCP probe (`agy -p` calling `pilah_pilah:pilah_context`) succeeded (`call_mcp_tool` `DONE` in `1.04s`, indexing `234` files, `1,022` nodes, `1,299` relations, `116` tests; `total_tokens: 51,421`).
