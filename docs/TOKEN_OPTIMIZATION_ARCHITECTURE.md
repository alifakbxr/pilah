# Token Optimization Architecture

PILAH provides a deterministic, multi-layer optimization engine designed to maximize the token efficiency of Google Antigravity coding agents. Rather than relying on lossy heuristics or costly secondary model calls, PILAH implements local computational transforms that eliminate redundant context while strictly preserving semantic meaning, code syntax, and execution correctness.

---

## 1. Multi-Layer Architecture (Layers A through E)

The optimization engine operates across five distinct layers in the agent execution lifecycle:

```
+-----------------------------------------------------------------------------------+
|                           Agent Execution Lifecycle                               |
+-----------------------------------------------------------------------------------+
|  [Layer A: Input Optimization] (src/context-compressor.mjs)                       |
|  - Semantic instruction compression & conversational padding removal              |
|  - Verbatim protection for code fences, inline code, paths, and safety rules      |
+-----------------------------------------------------------------------------------+
                                      |
                                      v
+-----------------------------------------------------------------------------------+
|  [Layer B: Output Optimization] (src/output-filter.mjs)                           |
|  - Command-aware output reducers (git, tests, builds, search, packages, JSON)     |
|  - RTK-style Tee Raw Output Store with single-line recovery hint                  |
+-----------------------------------------------------------------------------------+
                                      |
                                      v
+-----------------------------------------------------------------------------------+
|  [Layer C: Context Retrieval & Deduplication] (src/context-compressor.mjs,        |
|                                                src/context-slices.mjs)            |
|  - Incremental SQLite code graph & targeted line-window slicing                   |
|  - Cross-turn SHA-256 fragment deduplication                                      |
+-----------------------------------------------------------------------------------+
                                      |
                                      v
+-----------------------------------------------------------------------------------+
|  [Layer D: Agent Orchestration & Subagent Tax Avoidance]                          |
|  - 5-tier task complexity router (src/orchestration-advisor.mjs)                  |
|  - Subagent spawn tax calculation to avoid wasteful multi-agent swarms            |
+-----------------------------------------------------------------------------------+
                                      |
                                      v
+-----------------------------------------------------------------------------------+
|  [Layer E: State Continuity & Memory Management] (src/compact-continuity.mjs)     |
|  - Compact Continuity Package with Critical/Important token budgeting             |
|  - Post-compact file existence and git HEAD drift verification                    |
+-----------------------------------------------------------------------------------+
```

---

## 2. Layer Deep Dive

### Layer A: Input Optimization (`src/context-compressor.mjs`)

When long system instructions or verbose prose are prepared for agent consumption, `compressContextText(text, { level = 'standard', maxChars = 0 })` eliminates conversational padding, decorative horizontal rules, and redundant whitespace while keeping technical artifacts verbatim.

#### Invariant Protection Algorithm
1. **Fenced Code Block Isolation:** Text is split on ```` ```...``` ```` fences; fenced blocks bypass prose transforms completely.
2. **Directive Protection:** Any line matching `MUST`, `NEVER`, `REQUIRED`, `FORBIDDEN`, `DO NOT`, `PROHIBITED`, `CRITICAL`, `WARNING`, or `SECURITY` (`PROTECTED_DIRECTIVE_RE`) is kept verbatim.
3. **Inline Code Masking:** Inline backtick spans (`` `...` ``) are masked into `__CODE_i__` placeholders before prose rewrites and restored verbatim afterward.
4. **Compression Levels:**
   - `light` / `standard`: Removes filler preambles (`"In order to"`, `"Please note that"`, `"Make sure that you"`, `"essentially"`, `"basically"`), normalizes wordy connectives (`due to the fact that` → `because`), and collapses extra spaces.
   - `dense`: Applies stricter article stripping on non-path/non-command pure prose lines (`!PATH_OR_CMD_RE.test(line)`).
5. **Budget Cap:** Optional `maxChars` enforces a strict ceiling with explicit `... [budget cap reached]` disclosure.

---

### Layer B: Output Optimization (`src/output-filter.mjs`)

Terminal commands frequently produce thousands of lines of progress bars, passing test output, and directory noise. Layer B uses command-aware parsers (`detectOutputKind(text, command)`) to filter 9 specific output classes while unconditionally preserving lines matching `ERROR_LINE_RE` (`error`, `fail`, `exception`, `fatal`, `panic`, `traceback`, stack frames, `TS\d{4}:`):

| Output Type | Detection Heuristic | Reduction Strategy | Measured Savings |
| :--- | :--- | :--- | :--- |
| **`test_output`** | `npm test`, `vitest`, `jest`, `pytest`, `go test`, `cargo test`, `node --test` | Preserves failure lines + 6 lines of context and summary lines; collapses passing runs (`✔`, `PASS`) into count summaries. | **95.7%** |
| **`build_log`** | `tsc`, `vite`, `webpack`, `cargo build/check`, `go build`, `eslint`, `ruff` | Strips progress noise and intermediate steps; preserves diagnostics, warnings, and fatal errors. | **93.7%** |
| **`file_listing`** | `ls`, `find`, `tree`, `dir` | Emits an extension histogram + top directories summary plus first 20 entries when listings exceed 25 lines. | **92.4%** |
| **`search_output`** | `grep`, `rg`, `ag`, `ack`, `git grep` | Groups matches by file, keeps up to 5 matches per file, and summarizes truncated matches cleanly. | **85.9%** |
| **`git_status`** | `git status` | Preserves branch header and groups working tree entries by status and parent directory. | **85.5%** |
| **`git_log`** | `git log` | Compacts verbose commit blocks into short hash (`7` chars), author, date, and commit subject lines. | **79.9%** |
| **`package_meta`** | `npm ls/outdated/audit`, `pip list`, `cargo tree` | Retains top-level packages and warnings/vulnerabilities while collapsing deep transitive dependency lines. | **74.8%** |
| **`json_output`** | Valid JSON up to 250 KB | Keeps critical keys (`error`, `summary`, `status`, `warnings`, `failures`) intact while head/tail-folding large arrays (>5 or >10 items). | Structured compact |

#### Tee Raw Output Store & Single-Line Recovery Hint
When `teeDir` is supplied (`--tee` in CLI, writing to `$PILAH_DATA_DIR/raw_output/`) and the output is truncated or reduced by $\ge 20\%$:
- **Storage Format:** `<teeDir>/<safe_label>-<sha256_12>.log` (e.g., `test_output-e2a859ec1234.log`), up to 2 MB max.
- **File Security:** Created with directory mode `0o700`, file mode `0o600`, validated with strict ID regex (`/^[a-zA-Z0-9_-]{4,64}$/`) and `fs.realpathSync` prefix traversal checks on read.
- **Circular Retention:** Automatically prunes old `.log` files beyond the 50 most recent captures.
- **Single-Line Hint:** Appends:
  ```text
  [PILAH tee: <raw_lines>→<filtered_lines> lines (<saved_pct>% saved). Raw: pilah filter --raw <id>]
  ```

#### Backward History Masking (`maskToolOutputHistory`)
When maintaining long multi-turn histories, `maskToolOutputHistory()` adapts a FIFO backward scan protection window:
- Unconditionally exempts the latest turn (`protectLatestTurn`), `pilah_verify`/`pilah_evidence`/`ask_user`/`enter_plan_mode`/`exit_plan_mode`, and any output containing error lines (`ERROR_LINE_RE`).
- Protects the most recent `protectionThresholdTokens` (default `50,000`), and masks older bulky tool outputs (>80 tokens) once `minPrunableTokens` (default `30,000`) are accumulated.

---

### Layer C: Context Retrieval & Deduplication (`src/context-compressor.mjs`, `src/engine.mjs`)

### Targeted Slicing vs Full-File Loading (`src/context-slices.mjs`)
Instead of loading entire files into the agent context, `pilah_context(action="slices", queries=["src/auth.mjs:10-45"])` retrieves bounded, secret-redacted line windows (up to 6 ranges). On large source files, targeted slicing achieves **97.6% token reduction** compared to reading whole files, and `distillCodeSlice` can collapse verbose function bodies (`pilah skeleton --distill`).

### Cross-Turn Fragment Deduplication (`src/context-compressor.mjs`)
`deduplicateContextFragments(fragments, { seenHashes })` hashes normalized text snippets (>80 chars) with SHA-256 and replaces repeat occurrences in multi-slice responses or multi-turn fragment streams with compact references:
```text
[Already in context: src/auth.mjs:10-45 (sha256:d8a2f41b)]
```
In benchmark measurements on repeated multi-turn context loads, this achieves **57.0% token reduction**.

---

### Layer D & Layer E Overview
- **Layer D (`src/orchestration-advisor.mjs`):** Classifies 5 complexity tiers and computes subagent spawn tax (`estimateSubagentTax`) to prevent delegation on simple tasks (**65.7%** measured reduction). See [Agent Efficiency](AGENT_EFFICIENCY.md).
- **Layer E (`src/compact-continuity.mjs`):** Distills task state into Critical/Important budget packages (**95.6%** measured reduction) and verifies filesystem/git state across compaction boundaries. See [Compact Continuity](COMPACT_CONTINUITY.md).

---

## 3. CLI & MCP Invocation

### CLI Usage (`scripts/pilah.mjs`)
```bash
# Filter command output with command-aware parsing and Tee recovery store
npm test 2>&1 | pilah filter --command "npm test" --tee

# Retrieve previously stored full raw output by recovery ID
pilah filter --raw test_output-e2a859ec1234

# Compress instruction prose while preserving code & safety directives
cat instructions.md | pilah filter --compress --level dense

# Query codebase symbols and inspect graph coverage via CLI
pilah inspect /path/to/project
pilah context /path/to/project "authenticate"
pilah skeleton --distill /path/to/project src/engine.mjs
```

### MCP Tool Usage (`pilah_context`)
```json
{
  "workspace": "/path/to/project",
  "action": "slices",
  "queries": ["src/auth.mjs:10-45"]
}
```
