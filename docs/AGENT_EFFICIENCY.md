# Agent Efficiency & Orchestration Router

Multi-agent coordination can accelerate genuinely independent workstreams, but indiscriminate subagent spawning wastes significant quota on repeated prompt setup. PILAH implements a **Task Complexity Router** and **Subagent Spawn Tax Estimator** (`src/orchestration-advisor.mjs`) aligned with Google Antigravity's native agent commands.

---

## 1. The Subagent Spawn Tax

Every subagent launched in Antigravity incurs a recurring initialization cost before writing a single line of code:
- Base system prompt and role instructions (`~2,400` default model baseline tokens)
- Shared repository rules, tool schemas, and task brief (`~1,800` default baseline tokens)
- Multiplied across `workers` independent agent contexts instead of reusing one session window.

When an agent delegates a simple routine edit to a background subagent, the coordination tax frequently exceeds the entire execution cost of finishing the change directly in the primary coordinator turn.

---

## 2. 5-Tier Task Complexity Framework (`classifyTaskComplexity`)

`classifyTaskComplexity(task)` classifies any task payload into five ordered tiers:

| Priority Order | Tier | Trigger Condition | Recommended Topology |
| :--- | :--- | :--- | :--- |
| **1** | **`HIGH_RISK`** | `task.high_risk === true \|\| task.security_sensitive === true \|\| task.destructive === true` | Primary executor + explicit Maker-Checker independent reviewer / evidence verification gate |
| **2** | **`PARALLELIZABLE`** | `workstreams.length >= 2 && dependencies === 'low' && file_ownership === 'independent'` | Native `/swarm` (paid) or `@subagent` workers capped by `maxWorkers` |
| **3** | **`COMPLEX`** | `task.hard_reasoning === true \|\| milestones >= 2 \|\| workstreams.length >= 2` | Native `/teamwork` (long-horizon multi-milestone) or `/boost` (tightly coupled hard reasoning) |
| **4** | **`STANDARD`** | `task.cross_file === true \|\| task.uncertainty === true` | Single agent with targeted `pilah_impact` / `pilah_context` lookups |
| **5** | **`SIMPLE`** | Default fallback (local single-file edits, minor fixes) | Single agent (`0` subagents, `0` coordination overhead) |

---

## 3. Mathematical Spawn Tax Model (`estimateSubagentTax`)

Before advising subagent creation, `estimateSubagentTax()` evaluates whether multi-agent execution is token-economical:

### Parameters & Defaults
- `workerCount`: Bounded integer `[1, 8]`
- `systemPromptTokens`: Default `2400`
- `sharedContextTokens`: Default `1800`
- `perWorkstreamTokens`: Default `2500`
- `independent`: Boolean (`workstreams >= 2 && dependencies === 'low' && file_ownership === 'independent'`)

### Equations
- **Single-Agent Cost:**
  $$T_{\text{single}} = T_{\text{sys}} + T_{\text{shared}} + (W \times T_{\text{workstream}})$$

- **Per-Worker Coordination Overhead ($W > 1$):**
  $$T_{\text{overhead}} = T_{\text{sys}} + T_{\text{shared}} = 4200 \text{ (default)}$$

- **Spawn Tax Added ($W > 1$):**
  $$T_{\text{tax}} = (W - 1) \times T_{\text{overhead}}$$

- **Multi-Agent Total ($W > 1$):**
  $$T_{\text{multi}} = W \times (T_{\text{overhead}} + T_{\text{workstream}})$$

- **Cost Multiplier:**
  $$M = \text{round}\left(\frac{T_{\text{multi}}}{T_{\text{single}}} \times 100\right) / 100$$

- **Worthwhile Gate:**
  - For $W = 1$: `worthwhile = false`, `subagent_tax_tokens = 0`, `tax_multiplier = 1`.
  - For $W \ge 2$: `worthwhile = independent && workers >= 2 && taxMultiplier <= 2.2`.

### Measured Benchmark Result
On the benchmark multi-step routing test in `benchmarks/optimization-suite.mjs`, keeping coupled or small work in a single native agent rather than spawning 4 redundant workers dropped estimated turn tokens from **26,800** to **9,200** — a **65.7% token reduction** with zero loss of task completion.

---

## 4. Native Antigravity Command Alignment (`adviseOrchestration`)

`adviseOrchestration(task)` explicitly checks `surface` (`app`, `cli`, `ide`), plan `tier` (`free`, `pro`, `ultra`, `paid-other`), and `available_commands`:
- **Never executes automatically:** Returns `status: "recommendation-only"`, `user_approval_required: true`, `automatic_worker_launch: false`.
- **Plan-Tier Guardrail:** Never recommends `/swarm`, `/teamwork`, or `/boost` on `free` tier; falls back cleanly to `single-agent`, `@subagent`, or `/run-workflow`.
- **MCP Invocation:** Query recommendations cleanly via `pilah_context`:
  ```json
  {
    "workspace": "/path/to/project",
    "action": "orchestration",
    "task": {
      "tier": "pro",
      "available_commands": ["/swarm", "/teamwork", "@subagent"],
      "workstreams": ["api-routes", "ui-panel", "unit-tests"],
      "dependencies": "low",
      "file_ownership": "independent"
    }
  }
  ```
