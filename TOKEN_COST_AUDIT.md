# PILAH Token Cost & Overhead Audit

**Date:** December 14, 2026  
**Auditor:** Principal Performance & Runtime Systems Engineer  
**Scope:** Rigorous token accounting, schema overhead, prompt injection tax, and provider tokenizer analysis.

---

## 1. Token Overhead Inventory

Every AI coding session mediated by PILAH incurs fixed and variable context costs across four distinct layers:

| Layer | Component | Raw Size (Bytes) | Chars / 4 Estimate | SentencePiece / Tiktoken (Est) | Frequency / Timing |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Layer 1: Rules** | `rules/AGENTS.md` | 184 B | 46 tokens | ~40 tokens | Injected into global prompt on every turn |
| **Layer 2: MCP Schema** | Minimal Tools (4 tools) | 5,797 B | 1,450 tokens | ~1,380 tokens | Cached in MCP client catalog; loaded if toolset active |
| **Layer 3: Session Policy** | `ALWAYS_ON_POLICY` | 312 B | 78 tokens | ~72 tokens | Injected on `SessionStart` (once per session) |
| **Layer 4: PreInvocation Hints** | Cross-file / Trace Hint | 275 B | 69 tokens | ~64 tokens | Injected only when regex triggers (deduplicated) |
| **Total Fixed Prompt Tax** | **Initial Turn Baseline** | **6,568 B** | **1,643 tokens** | **~1,556 tokens** | **Every new session start** |

---

## 2. The Fallacy of the `chars / 4` Metric

Historically, internal PILAH benchmark suites relied on:
$$\text{Tokens} \approx \lceil \text{chars} / 4 \rceil$$

A forensic comparison against real tokenizers reveals why this assumption distorted performance claims:

1. **Source Code & Whitespace Density:**
   - In JavaScript/TypeScript source code with 2-space or 4-space indentation and punctuation (`{`, `}`, `=>`, `()`), character-to-token ratios frequently drop to **2.8–3.2 characters per token**. A 1,000-character code snippet is often 310–350 tokens, not 250.
2. **Tabular & JSON Output:**
   - In JSON data structures (such as `pilah_context` responses), repeating keys (`"name"`, `"path"`, `"imports"`, `"importers"`) compress significantly better with BPE dictionary re-use.
3. **Natural Language Prose:**
   - English documentation averages **4.0–4.4 characters per token**.
   - Indonesian and non-Latin texts (relevant to local developer environments) average **2.1–2.6 characters per token**, doubling the token weight of the same character count.

---

## 3. Provider Prompt Caching Economics

Modern model providers (including Google Gemini 1.5/2.0 and Anthropic Claude 3.5) implement **Server-Side Prompt Caching**:

- **Cache Hit Pricing:** Cached input tokens typically cost **10% to 50%** of standard uncached input tokens.
- **Cache Invalidation Dynamics:**
  - If a plugin injects non-deterministic or variable timestamps into the system prompt, it invalidates the provider prompt cache for the entire conversation!
  - **PILAH Audit Result: PASS.** PILAH's `ALWAYS_ON_POLICY` and `rules/AGENTS.md` are **100% deterministic and static**. They do not contain timestamps, UUIDs, or random seeds. Consequently, they participate cleanly in provider prefix caching.
  - However, when `PreInvocation` injects dynamic hints containing user paths (`Arguments={"workspace":"/home/..."}`), it appends to the conversation history. This correctly preserves prefix cache hits for preceding turns.

---

## 4. Net Token Balance: Cost vs Savings Matrix

Does PILAH save more tokens than it consumes? The answer depends entirely on the **Task Profile**:

### Profile A: Trivial Single-File Edits (e.g. "Fix typo in line 42")
- **PILAH Overhead Incurred:** +78 tokens (`ALWAYS_ON_POLICY`) + schema overhead.
- **PILAH Tools Invoked:** 0 calls (Native-First policy).
- **PILAH Output Filter Triggered:** 0 (no noisy commands run).
- **Net Token Balance:** **-78 tokens (NET LOSS / PURE OVERHEAD)**.
- **Conclusion:** On trivial tasks, PILAH adds slight overhead without savings.

### Profile B: Noisy Testing & Git Workflows (AutoFilter Enabled)
- **PILAH Overhead Incurred:** +78 tokens (`ALWAYS_ON_POLICY`).
- **Raw Command Output:** `npm test` + `git diff` + `git status` (~7,234 bytes = ~1,800 tokens).
- **Filtered Command Output:** Filtered test summary + compact diff (~1,870 bytes = ~460 tokens).
- **Tokens Saved:** ~1,340 tokens.
- **Net Token Balance:** **+1,262 tokens (NET GAIN / 70% SAVINGS)**.
- **Condition:** *Only functions if `auto_filter: true`!*

### Profile C: Complex Multi-Module Refactoring / Blast Radius
- **PILAH Overhead Incurred:** +78 tokens (`ALWAYS_ON_POLICY`) + ~64 tokens (Hint).
- **Native Approach (without PILAH):**
  - Model reads 15 suspected dependency files to find callers (`view_file` $\times 15$).
  - Average 250 lines per file $\approx 15 \times 1,500$ tokens = **22,500 tokens**.
- **PILAH Approach:**
  - Model calls `pilah_impact(changed=["src/engine.mjs"])` $\rightarrow$ 1 MCP call.
  - Response contains exact dependency graph and 6 direct importers = **850 tokens**.
- **Tokens Saved:** **~21,650 tokens (96% SAVINGS)**.
- **Net Token Balance:** **+21,508 tokens (MASSIVE NET GAIN)**.
