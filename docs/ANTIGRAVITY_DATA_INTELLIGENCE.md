# Antigravity Data Intelligence

PILAH includes a strictly read-only **Antigravity Data Intelligence** subsystem (`src/data-intelligence.mjs`). This subsystem gathers provenance-tagged context signals across authorized workspaces, SQLite task checkpoints, local skill catalogs, and metadata-only Antigravity session records to surface relevant engineering context without secret leaks or context bloat.

---

## 1. Operating Boundaries & Safety Constraints

Data intelligence in PILAH operates under strict, fail-closed security constraints:

1. **Strictly Read-Only Inspection:** `gatherContextIntelligence()` never writes, modifies, or deletes Antigravity configuration files, session databases, or workspace source files.
2. **Prohibited Secret & Token Filtering:** Every extracted candidate item is screened against `SECRET_RE` before entering the candidate pool. Any text matching patterns for passwords, `api_key`, tokens (`access_token`, `refresh_token`), `cookie`, `authorization`, `private_key`, `secret`, `Bearer ...`, `gh[pousr]_...`, `sk-...`, or AWS keys (`AKIA...`) is immediately dropped.
3. **Metadata-Only Session Inspection:** When reading `$PILAH_DATA_DIR` / Antigravity local history (`scanConversationHistory`), PILAH collects only session IDs, model identifiers, turn counts, and timestamps — raw prompt bodies and user transcripts are never ingested.
4. **No Network Transmission:** All extraction, hashing, ranking, and token budgeting execute locally inside the Node.js process.
5. **Bounded Token Budget:** Results are packed strictly within `maxTokens` (default `1000` in module API; `250`–`8000` via `budget_tokens` in MCP tool arguments).

---

## 2. Discovered Data Sources

| Source Tier | Reader | Verified On Disk? | Extracted Fields |
| :--- | :--- | :--- | :--- |
| **1. Workspace Instructions** | `inspectInstructionDrift(workspaceRoot)` | Yes (`verified: true`) | Active instruction files (`AGENTS.md`, etc.), line count, quality grade |
| **2. Active Tasks & Decisions** | SQLite `tasks`, `task_checkpoints`, `task_reviews` | When audited (`rev?.verdict === 'PASS'`) | Task goal, status/phase, audit verdict, confirmed checkpoint decisions |
| **3. Discovered Skills** | `discoverSkills({ workspace })` | Yes (`verified: true`) | Top 20 installed/workspace skills (`name`, `source`, summary description) |
| **4. Session Metadata** | `scanConversationHistory({ dataDirPath, limit: 5 })` | No (`verified: false`) | Short conversation ID, model name, user turn count, `updated_at` |

---

## 3. Provenance, Staleness Decay & Ranking Algorithm

Every candidate item pushed through `pushItem()` is assigned a SHA-256 content ID (`category:clean`), truncated safely to `260` characters, and scored deterministically:

### Relevance Scoring
If a `query` is supplied, whitespace terms ($\ge 2$ characters) are matched case-insensitively against the candidate text:

$$\text{relevance} = \begin{cases} \min\left(1,\; 0.5 + \frac{\text{hits}}{\text{terms}} \times 0.5\right) & \text{if } \text{hits} > 0 \\ 0.2 & \text{if } \text{hits} = 0 \end{cases}$$

When no query is provided, `relevance` defaults to `0.5`.

### Staleness & Confidence Calculation
- **Staleness Penalty:** Items with timestamps older than `staleAfterDays` (default `14` days) are flagged `stale: true` and receive a `-0.25` confidence penalty.
- **Confidence Score:**

$$\text{confidence} = \max\left(0.1,\; \text{base} - (\text{stale} \mathbin{?} 0.25 : 0)\right)$$

Where `base` is `0.95` for verified items (instructions, skills, audited PASS tasks) or source-specific base scores (`0.85`–`0.88` unverified tasks/decisions, `0.75` session metadata).

### Sorting & Budget Packing
1. Non-stale items always sort ahead of stale items (`a.stale !== b.stale`).
2. Within the same staleness tier, items sort descending by composite score `relevance * confidence`.
3. Candidates are greedily packed until `usedTokens + item.tokens_est <= maxTokens`, tracking omitted candidates in `omitted_for_budget`.

---

## 4. MCP Integration & Response Schema

Agents query data intelligence via `pilah_context`:

```json
{
  "workspace": "/path/to/project",
  "action": "intelligence",
  "query": "authentication",
  "budget_tokens": 1000
}
```

### Returned Envelope (`pilah-context-intelligence-v1`)

```json
{
  "schema": "pilah-context-intelligence-v1",
  "workspace_root": "project",
  "selected": [
    {
      "id": "a1b2c3d4e5f6",
      "category": "instruction",
      "text": "Active instruction file rules/AGENTS.md (12 lines, grade A)",
      "source": "rules/AGENTS.md",
      "timestamp": "2026-12-13T03:00:00.000Z",
      "verified": true,
      "stale": false,
      "confidence": 0.95,
      "relevance": 0.5,
      "tokens_est": 15
    }
  ],
  "total_candidates": 4,
  "omitted_for_budget": 0,
  "estimated_tokens": 68,
  "budget_tokens": 1000,
  "privacy_posture": "read_only_local_metadata_and_workspace_verified_only"
}
```
