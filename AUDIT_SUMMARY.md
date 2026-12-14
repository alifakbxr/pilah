# PILAH Forensic Audit Summary

**Date:** December 14, 2026  
**Auditor:** Principal Performance & Runtime Systems Engineer  
**Target Repository:** `https://github.com/alifakbxr/pilah`  
**Active Branch:** `feat/v1.5.0-enhancements` (`85899c54f3c94825a091cc673d1177d0856e4690`)  
**Base Commit (main):** `46b29a87680a828a144efca321519d374d159901` (8 commits ahead, +6,821 / -5,541 lines across 112 files)  
**Runtime Environment:** Node.js v26.13.1 (Linux x86_64, zero external npm runtime dependencies)

---

## 1. Executive Verdict: Truth-in-Optimization

The user's skepticism was **fully justified**. A rigorous, forensic inspection of the codebase, lifecycle hooks, and empirical live execution revealed significant divergences between documentation claims and runtime reality:

1. **The Layer B AutoFilter "Reality Gap" (Critical Finding):**
   - **Claim:** PILAH automatically compresses noisy command outputs (`git status`, `git diff`, `npm test`, `pytest`, `cargo test`) by 70–83% to prevent context bloat.
   - **Runtime Reality:** In `src/security.mjs:105`, `getAutoFilterMode()` returns `readSettings().auto_filter === true`. In fresh installations and the default configuration, `auto_filter` is `false` (`undefined`). Consequently, `maybeBuildAutoFilterOverwrite` at `scripts/hook.mjs:402` aborts immediately, and **automatic command output compression was completely inactive out-of-the-box**. Unless a user manually executed `pilah autofilter on`, no output filtering ever occurred during regular coding workflows.
2. **The "Always-On" Prompt Overhead Tax:**
   - **Claim:** PILAH optimizes agent token consumption.
   - **Runtime Reality:** On every session initialization (`SessionStart`), if `mode === 'always-on'`, PILAH injects a 312-character (`~78` tokens) system message (`ALWAYS_ON_POLICY`). On trivial prompts (e.g., editing a typo, answering a simple question), this injected text acts as a **pure token tax** with zero counterbalancing reduction.
3. **The Native-First Paradox:**
   - **Claim:** PILAH reduces LLM token consumption by guiding agents.
   - **Runtime Reality:** PILAH's policy instructs agents: *"Simple edit: Native first; zero calls"*. When the agent obeys this instruction, it uses built-in tools (`read_file`, `edit_file`) and makes **zero calls** to PILAH's MCP server. During such sessions, PILAH provides **0% token savings** while consuming static schema context (5,797 bytes) and hook execution latency (~50ms/turn).
4. **Synthetic `chars / 4` vs Provider Billing Tokens:**
   - **Claim:** Benchmark tables reported "Tokens Saved" up to 60–80%.
   - **Runtime Reality:** These metrics were derived from `benchmarks/optimization-suite.mjs` using the naive heuristic `ceil(chars / 4)` on synthetic strings. Provider tokenizers (Gemini SentencePiece / OpenAI Tiktoken) vary widely (2.5 to 5.2 chars per token depending on code indentation and whitespace). Furthermore, modern providers employ prompt caching; shaving non-cached characters does not translate linearly into billing reductions.
5. **Code Intelligence Accuracy (The Working Core):**
   - PILAH's deterministic AST graph parser (`src/scanner.mjs`, `src/graph.mjs`), impact blast-radius analyzer (`src/engine.mjs`), and integrity verifier (`src/integrity-verifier.mjs`) are mathematically sound, fast (<15ms locally), and operate with zero external dependencies via `node:sqlite`. When explicitly invoked for complex, cross-file refactoring, `pilah_context` and `pilah_impact` replace dozens of exploratory `read_file` calls with 1–2 structured graph responses.

---

## 2. Repository & Architecture State

| Component | Status | Empirical Measurement / Evidence |
| :--- | :--- | :--- |
| **Test Suite** | **PASS** | 629 passing tests across 75 test suites (`node --test`), 0 failed, 6.7s duration |
| **ESM Syntax Gate** | **PASS** | 82 production ESM files verified via `node scripts/check-syntax.mjs` |
| **MCP Protocol Validation** | **PASS** | 6/6 protocol checks pass, 4 tools registered, 5,797 bytes schema |
| **Antigravity CLI Compliance**| **PASS** | `agy plugin validate --strict .` passes with 0 warnings |
| **External Dependencies** | **PASS** | 0 external npm production dependencies; pure Node.js built-ins (`node:fs`, `node:path`, `node:sqlite`) |
| **Workspace Authorization** | **PASS** | Strict containment prevents path traversal and unapproved filesystem access |
| **Live Host Integration** | **PASS** | Verified live via Antigravity CLI subprocess and MCP socket probes |

---

## 3. High-Level Call Graph & Lifecycle Map

```mermaid
flowchart TD
    subgraph AntigravityHost["Antigravity Host Runtime"]
        UserPrompt["User Prompt"] --> SessionStartEvent["SessionStart Hook"]
        SessionStartEvent --> PreInvocationEvent["PreInvocation Hook"]
        PreInvocationEvent --> ModelInference["Model Inference (Gemini)"]
        ModelInference --> PreToolEvent["PreToolUse Hook"]
        PreToolEvent --> ToolExec["Tool Execution"]
        ToolExec --> PostToolEvent["PostToolUse Hook"]
        PostToolEvent --> LoopEnd["Next Turn / Stop"]
    end

    subgraph PilahAlwaysOn["PILAH Runtime Layer"]
        SessionStartEvent --> HookSession["scripts/session-hook.mjs"]
        HookSession -- "if always-on" --> InjectPolicy["Inject ALWAYS_ON_POLICY (~78 tokens)"]
        
        PreInvocationEvent --> PreInvHook["scripts/pre-invocation-hook.mjs"]
        PreInvHook --> SkillGuide["src/skill-guidance.mjs (~50ms)"]
        SkillGuide -- "if cross-file signal" --> InjectHint["Inject Scoped MCP Hint (Deduplicated)"]
        
        PreToolEvent --> PreToolHook["scripts/hook.mjs (~68ms)"]
        PreToolHook --> AutoFilterCheck{"auto_filter == true?"}
        AutoFilterCheck -- "NO (Default)" --> PassThrough["Pass-through (0% compression)"]
        AutoFilterCheck -- "YES (Opt-in)" --> WrapPipe["Wrap with pilah filter --tee (70-83% compression)"]
        
        PostToolEvent --> FileHook["scripts/file-hook.mjs (~58ms)"]
        FileHook --> StoreAudit["Observe Task Tool Activity in SQLite"]
    end
```

---

## 4. Summary of Key Discoveries

1. **AutoFilter Activation:** The Layer B output filter is extremely effective (compressing git statuses from 894B to 192B [78.5%] and test runs from 4,078B to 686B [83.2%]), but was dormant because it required explicit configuration.
2. **Hook Execution Latency:** Each turn incurs ~150–180ms total hook overhead across the lifecycle (`PreInvocation` ~52ms, `PreToolUse` ~68ms, `PostToolUse` ~58ms). This is acceptable for human typing speeds but must be kept strictly bounded.
3. **Session Context Footprint:** 
   - Static MCP Schema: 5,797 bytes (~1,450 tokens)
   - Rules (`rules/AGENTS.md`): 184 bytes (~46 tokens)
   - Injected Policy (`ALWAYS_ON_POLICY`): 312 bytes (~78 tokens)
   - Injected Hint (when triggered): 275 bytes (~69 tokens)
4. **Token Billing Disconnect:** On Google Antigravity, cached prompt tokens have different billing and latency characteristics than fresh tokens. Character counting (`chars / 4`) obscured this nuance.
