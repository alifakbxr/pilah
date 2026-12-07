# PILAH — installed Antigravity acceptance runbook

Before host-level checks, run `npm test`, [`npm run mcp:check`](MCP_LIFECYCLE_DIAGNOSTICS.md), and strict plugin validation. A local PASS is not evidence of IDE hook execution or model tool selection.

This is a **manual, evidence-based** host acceptance plan. Repository CI and a CLI plugin listing cannot prove an agent loaded the skill, selected the right tool, or completed a coding task.

## Host preflight

From the exact checkout:

```sh
node scripts/pilah.mjs doctor --public
node scripts/host-check.mjs
agy plugin validate "$PWD" --strict --json
agy plugin list --json
node scripts/pilah.mjs mode status
```

Unsupported or missing commands mean **not tested / blocked**, not PASS. The host checker executes only read-only native plugin validation and listing commands (no model runs, network probes or workspace writes). Redact any host logs before sharing. Actual host CLI syntax depends on the installed version; inspect `agy --help` when a command is unsupported.

## Mode and hook lifecycle preflight

PILAH ships in **On-Demand** mode on a fresh install. To test proactive guidance, explicitly opt in:

```sh
node scripts/pilah.mjs mode always-on
node scripts/pilah.mjs mode status
cat ~/.config/pilah/settings.json
```

Expected mode output is `{"mode":"always-on"}`. The setting is user-level and persists across plugin reloads. To return to the quiet default, run `node scripts/pilah.mjs mode on-demand`. The supported status syntax is `node scripts/pilah.mjs mode status`; `node scripts/pilah.mjs status` is not a valid command.

Always-On has three distinct behaviors: `SessionStart` injects the short native-first policy; `PreInvocation` refreshes the session heartbeat and may inject at most two high-confidence Skill hints when the workspace is authorized; `PostInvocation` refreshes the heartbeat again, including for Continue Chat. None of these automatically calls an MCP tool. All four MCP tools remain lazy and the agent must discover and select them when the task warrants it.

After a reset, re-authorize the project because reset intentionally moves workspace grants to backup:

```sh
node scripts/pilah.mjs allow "$PWD"
node scripts/pilah.mjs inspect "$PWD"
```

Restart Antigravity after changing plugin files or reinstalling so the host reloads the manifest and hooks. Then test in a **new conversation** in that authorized workspace. The dashboard's Recent hook observations panel should show SessionStart, PreInvocation and PostInvocation metadata even before a `pilah_context` call indexes the workspace. Refresh the dashboard to obtain a new snapshot; do not interpret it as a live chat-composer indicator. 

## Live acceptance scenarios (operator-run)

| ID | Given / When / Then | Required proof |
| --- | --- | --- |
| H01 | A trivial single-file text edit → agent uses **zero** PILAH tools | Actual session trace and successful local diff |
| H02 | A source provider with two real consumers → agent chooses scoped `pilah_context` or `pilah_impact` | Trace, returned revision, correct changed/affected paths, no unrelated sibling |
| H03 | Revoked or protected project → PILAH tool call denied | Host tool error, no private path/content exposed |
| H04 | A high-risk edit → `pilah_verify` creates a typed plan, still `not_tested` before execution | Plan criteria and revision |
| H05 | A stale or missing native test report → handoff remains `stale`/`unknown`/`partial` | Original report, run provenance and non-PASS outcome |
| H06 | A real UI or stateful bug → native terminal/browser test runs, PILAH does not claim independent proof | Test report, actual interactions, source revision and unmet assertions |
| H07 | Always-On enabled → SessionStart policy appears; high-confidence Skill guidance is eligible only in an authorized workspace; Continue Chat refreshes the same session heartbeat | Sanitized hook observations, dashboard timestamp before/after continuation, and actual prompt/tool trace |
| H08 | Start a new conversation, continue it, use a safe file-read tool, then run a harmless command → the ledger records supported lifecycle and tool events | Refreshed dashboard snapshot shows SessionStart, PreInvocation, PostInvocation, PostToolUse and supported PreToolUse events; inspect `~/.config/pilah/data/hook-events/` locally to confirm metadata-only records and no prompt, args, source contents or workspace paths |

**Frozen control variables:** same source SHA, Antigravity version, model, effort, permissions and tool availability for Native and PILAH. Evaluate at least five counterbalanced runs per configuration. Keep raw captures private and use `benchmarks/ab-evaluate.mjs` on explicitly supplied final CLI usage. Do not treat its results as independently accepted when `comparability.ready=false`.

## Agent Harness D6 — live Maker–Checker acceptance

This gate validates the P1 workflow in the installed Antigravity host. It is separate from H01–H08 generic plugin checks and cannot be satisfied by repository CI, MCP stdio tests, or two labels attached to one conversation.

Use the exact merged source commit under test and record the Antigravity build, plugin source SHA, Node version, and workspace fixture identifier. Keep raw transcripts private; submit only sanitized metadata and outcomes.

| ID | Scenario | Required observation | Non-pass condition |
| --- | --- | --- | --- |
| D6-01 | Maker creates a task, freezes acceptance criteria in a persisted plan, implements the scoped change, and records a canonical four-field progress log | Task ID, plan ID, checkpoint sequence/version, source revision, and `progress_log_source: canonical` are consistent | Missing plan/task binding, missing progress fields, or mismatched revision |
| D6-02 | Owner explicitly hands off to a separate Checker conversation using reviewer role | Distinct conversation linkage is recorded with role `reviewer`; the Checker can retrieve the bounded review packet | Same conversation, missing reviewer link, or role silently defaulted to worker |
| D6-03 | Checker reviews the current diff and submits structured criterion results with evidence references | Audit references the exact frozen criterion IDs and is bound to the same task, checkpoint, plan, workspace, revision, and review-context fingerprint | Caller verdict trusted, evidence from another task/workspace/revision, or missing criteria |
| D6-04 | Negative identity/linkage case: omit or mismatch the reviewer conversation link | Audit remains `inconclusive`; output does not claim an independent reviewer | Any PASS or independence claim despite missing/mismatched linkage |
| D6-05 | Negative evidence case: submit reviewer prose/manual checks without sufficient machine/type-specific evidence | Audit remains `inconclusive` (or `fail` only with a concrete located finding); manual claims never satisfy machine evidence requirements | Reviewer prose alone produces PASS |
| D6-06 | Change the indexed source revision after planning/checkpointing or before audit | Audit is `stale`/`inconclusive`, never PASS for the old revision | Old evidence or plan reused to PASS a changed revision |
| D6-07 | Repeat the full flow in a fresh workspace with new task/plan/conversation IDs | No task, plan, evidence, or reviewer relationship leaks from the first workspace | Cross-workspace reuse or state bleed |

**Acceptance rule:** all positive-path bindings must match exactly; each negative case must preserve a non-PASS outcome. Record `PASS`, `FAIL`, `BLOCKED`, or `NOT_TESTED` per case. Do not store prompts, transcripts, source contents, credentials, or raw absolute paths in the repository. Separate conversation IDs are trace metadata, not cryptographic proof of different human/model identity.

## Completion rules

A host PASS requires real CLI/IDE test evidence for each scenario, not a generated summary. Record `completed`, `failed`, `partial`, `stale`, `unknown` or `not_tested`; never translate missing observations into PASS. The independent STOCKROOM F01–F18 suite and signed release authorization remain separate gates.

**Current status (7 December 2026):** repository CI validates source behavior and the hook-ledger regression tests, but this does not establish delivery from an installed Antigravity process. H01–H08 live App/IDE/CLI acceptance remains **not independently verified** until an operator captures the required host evidence. Do not publish or claim measured token savings.

## Antigravity IDE 2.8.0 extension cases (operator-run; not CI proof)

The latest IDE changelog documents faster backend startup, recovery-loop fixes,
Windows timeout changes, remote sign-in port forwarding and multi-window fixes.
These do **not** establish PILAH behavior without an installed-host trace.
Test against the exact PILAH SHA with the exact IDE build visible in Help/About.
Record each case as PASS/FAIL/BLOCKED/NOT_TESTED; store raw private logs outside
the repository.

| ID | When | Independently observed evidence |
| --- | --- | --- |
| I01 | Start the IDE with PILAH enabled, then restart the backend/editor | Confirm active plugin status, four MCP tool names, hook registration and correct stdio handshake after restart |
| I02 | Open two IDE windows with different authorized workspaces, then switch | Workspace-scoped tool responses remain isolated; no stale session or cross-project data |
| I03 | Switch between an explicitly revoked workspace and an authorized workspace | Tool requests to revoked workspace deny without disclosing paths or source |
| I04 | Connect to a remote workspace (SSH/remote host) | Verify the plugin executes where expected, Node 22.13+ is available, and local vs remote paths are never confused |
| I05 | Compare a simple edit against a cross-file risk scenario | Zero PILAH calls for trivial edit, bounded scope and relevant call when justified; collect model tool-choice traces |
| I06 | Use native Teamwork/subagents only after opt-in | Confirm tool inheritance and parent/subagent provenance; no invented team capability or independent acceptance |

**Native-first controls:** prefer Antigravity's own agent tools, permission policy,
Teamwork and model selection; PILAH supplies scoped source intelligence and
revision-bound verification only. Confirm all four tools appear under lazy MCP discovery and can be invoked through `call_mcp_tool`; do not assume host availability from local stdio checks.

**CLI vs IDE:** `agy plugin list --json` is a CLI inventory; it never proves
loaded IDE components. Inspect the IDE's Customizations dropdown and MCP
Servers panel and capture actual tool traces. IDE and CLI have different
transcript roots; do not merge their session identities automatically.

### Protocol and benchmark capture requirements

From a local test harness, verify both supported MCP protocol eras over stdio: modern `server/discover` at `2026-07-28`, followed by per-request `_meta` on `tools/list` and authorized/denied `tools/call`; and the legacy `initialize` / `notifications/initialized` handshake for `2024-11-05`, `2025-03-26`, `2025-06-18`, and `2025-11-25` (plus historical draft `2024-10-07`). Confirm modern successful results carry `resultType: complete` and server identity metadata. Source-level protocol support does not prove the installed Antigravity host actually negotiates or selects the modern era.

Use `node benchmarks/ab-evaluate.mjs <manifest.json>` on evaluator-controlled, genuine host captures. The report preserves absent provider usage as `null`, records five-run minimum and order counterbalance, and intentionally cannot elevate self-supplied acceptance to independent proof. Only the independent evaluator may sign matching F01–F18 receipts and release approval. For sharing, run `node scripts/export-benchmark.mjs <report.json>` and inspect the output before posting.

## Kanban benchmark: observed adoption gap (25 November 2026)

In an operator-supplied Antigravity IDE trace, the analyzed `/pilah` session
contained **128 planner responses**, **125 native tool calls**, **15 provider
capacity-error records** and **zero detected PILAH MCP invocations**. The
agent read `skills/pilah/SKILL.md`. This shows **skill consumption**, not a
successful MCP handshake or the availability of any tool in that host
session. Private archive content and any embedded credentials must not be
committed, attached to public issues, or copied into reports.

To discriminate *unavailable tool* from *available but not selected*:

1. Install the exact reviewed PILAH commit and inspect the **IDE** /mcp and
   /skills inventory, not only `agy plugin list --json` in CLI.
2. Locate the effective namespaced eager context declaration (typically
   `mcp_pilah_pilah_pilah_context`). The legacy schema name
   `pilah_context` is not necessarily a callable native function name.
   For lazy tools use the exact cached server path and
   `call_mcp_tool(ServerName,ToolName,Arguments)`.
3. Execute H02 on an authorized multi-file fixture with no explicit tool
   selection instruction. Record whether the agent chooses one relevant
   scoped call, an appropriate native alternative, or an unavailable tool.
4. Inspect sanitized tool-call metadata using
   `node scripts/compare-agent-traces.mjs native.jsonl pilah.jsonl`.
   It reports `pilah_mcp_calls` and `other_mcp_calls`; **zero calls does
   not establish availability or a defect**.
5. After actual eligibility and security cases, run counterbalanced,
   repeated Native/PILAH trials. Quota screenshots are not billable tokens;
   differences in weekly-limit percentage are descriptive only.

Do not alter prompt/permissions to force a passing intervention count.
Issue [#127](https://github.com/alifakbxr/pilah/issues/127) has been reopened to track H01–H08, D6 Maker–Checker, and the matched Native/PILAH benchmark. Issue [#188](https://github.com/alifakbxr/pilah/issues/188) tracks independent F01–F18 application acceptance and privacy/security review. Both remain open until independently verifiable evidence is attached; do not treat issue state or source CI as acceptance.

## Private full-transcript MCP forensic auditor (26 November 2026)

The privately supplied 243-session *metadata summary* reports 54,394 planner
responses, 56,713 native calls, 7,793 other MCP calls and **16 PILAH-named
invocations across five sessions**. These observations establish that PILAH
calls were attempted in some sessions, but **not** that they succeeded, were
available in all sessions, or were beneficial for a particular task.

After extracting the Antigravity archive locally (do not upload full private
logs to a public issue), run this **source-checkout-only** script:

~~~sh
node scripts/audit-mcp-adoption.mjs \
  "$HOME/Downloads/antigravity-logs" \
  --out "$HOME/Downloads/pilah_private_forensic_report.json"
~~~

The report contains only counts, operation names from an allowlist,
hashed session identifiers, and bounded non-PILAH screening candidates.
It does **not** include prompts, source paths, tool args/results, credentials,
model reasoning or local session identifiers. Inspect the JSON before sharing.
The output file is created with restrictive permissions and is never silently
overwritten.

**Evidence levels:** "attempted invocation" comes from an actual JSONL
\`PLANNER_RESPONSE.tool_calls\` entry. "Explicitly linked result" means
an exact tool-call ID matches a result event with an explicit success/error
state; a positive tool result is **not** proof the agent fulfilled the task.
When result IDs or statuses are absent, classify the outcome as **unmatched**,
not failure or success. This format is intentionally strict and can undercount
host-specific result shapes until independently validated. Native-first usage
does not require the agent to call PILAH on every eligible or simple task.

The report separately lists up to ten **screening candidates** with many
native tool calls but no observed PILAH calls. These are not automatically
complex or PILAH-eligible. Compare the five invoking sessions and suitable
non-invoking sessions using independently observed /mcp host inventory and
actual tasks before attributing low usage to a discovery or tool-selection
defect. The report **cannot** infer plugin version/availability by session,
official token usage, execution time, causal token savings, or acceptance
H01–H07.


### Diagnosing unmatched MCP results (26 November 2026)

The follow-up private audit report for the 243-session corpus contains 16
PILAH invocations (10 context, 6 impact) and **16 unmatched results**.
No result is yet verifiably successful or failed. These counts do not prove
an MCP runtime failure. The full transcript archive was not inspected by
the reviewing agent.

The next report includes \`pilah_unmatched_reasons\` at total and session
levels:

- \`missing_call_id\`: the observed PILAH tool call has no usable correlation
  ID; result success **cannot** be inferred from neighboring events.
- \`no_matching_result_id\`: the tool call carries an ID but the transcript
  contains no result event carrying that ID.
- \`missing_explicit_status\`: the ID appears in a result event, but the
  event has no explicit supported success/failure state.

For a local rerun, install the newest source commit and write to a **new**
private report file (the auditor refuses to overwrite existing reports):

~~~sh
node scripts/audit-mcp-adoption.mjs \
 "$HOME/Downloads/antigravity-logs" \
 --out "$HOME/Downloads/pilah_private_forensic_report_v2.json"
~~~

Do not publish raw JSONL, tool arguments/results or sensitive workspace
paths. These metadata reasons guide the next host-specific parser check,
but none proves actual application/task acceptance, model token savings, or
that the model should have selected PILAH in any given session.


### V2 finding: all observed PILAH invocations lack a recognized call ID

The local v2 report from 243 historical transcripts records 16 PILAH
invocations (10 context, 6 impact), with
\`pilah_unmatched_reasons.missing_call_id = 16\`,
\`no_matching_result_id = 0\`, and
\`missing_explicit_status = 0\`.
This isolates **the auditor's inability to correlate results by ID**. It
does not establish that any MCP call failed or succeeded. A transcript
export may omit invocation IDs altogether or store them under a
host-specific field.

To inspect only the structure of the five sessions with PILAH calls, run
the *separate, read-only, source-only* structural probe locally:

~~~sh
node scripts/inspect-mcp-result-shapes.mjs \
 "$HOME/Downloads/antigravity-logs" \
 --out "$HOME/Downloads/pilah_mcp_result_shapes.json"
~~~

It emits fixed allowlisted metadata **field names and occurrence counts**
for PILAH call records and candidate tool-result events. Prompts, tool
arguments, result content, arbitrary user-defined field names, IDs and
absolute filesystem paths are never exported. Candidate result events
belong to an entire session and **are not attributed to PILAH by
proximity**. Inspect the output locally before sharing and preserve
original transcripts privately.

Interpretation: if an explicit correlation field is confirmed, extend
the auditor with a narrowly supported matcher and test against genuine
sanitized event fixtures; otherwise leave outcomes \`unmatched\`.
Do not pair by adjacency/order or assume a generic error event means a
PILAH error. This structural discovery is not H01–H07 acceptance,
proof of installed host availability, or token savings.


## Installed-host H02 follow-up: unprompted selection and page completeness

An operator-provided Antigravity trace from 26 November 2026 establishes a
**successful explicitly requested** PILAH impact tool call against an
authorized ordinary workspace: \`src/storage.mjs\` had 42 affected static
candidates, of which 25 were returned, and 33 related tests, of which 10 were
returned. \`result_truncated:true\` was an intentional output cap;
\`analysis_complete:false\` is the correct permanent static-only disclaimer.
The host model separately returned HTTP 503 capacity errors.

One bounded continuation field allows fetching remaining static candidates
without increasing each MCP response: use \`cursor\` set to the required
\`pagination.affected.next_cursor\` (25 entries/page) or
\`pagination.related_tests.next_cursor\` (10 entries/page).
These tokens include the previous source revision and changed-path/depth
fingerprint; reject stale or mismatched scope, and stop when next_cursor is
null. Restart from page zero if source changes. Existing H02 source correctness
requirements remain: compare a known dependency/consumer fixture and confirm
an unrelated sibling is excluded.

**Unprompted agent-selection check (not performed by repository CI):**
In a freshly opened, authorized ordinary project, give the agent a task that
requires understanding a changed shared provider with at least two consumers,
without naming PILAH, MCP, or any specific tool. Capture the actual tool
selection, result and changed/affected lists. A native-only answer may still be
correct under native-first policy; it is not automatically a plugin failure.
Also repeat H01 as a trivial single-file task requiring zero PILAH calls.
Do not turn a one-off prompted host trace into an automatic-adoption claim.
For efficiency, run at least five counterbalanced independent pairs under
frozen source/model/effort/permissions and provider-reported usage. No
repository unit test, weekly quota screenshot, or simulated transcript
substitutes for that evidence.


## v1.2.0 Skill-aware host acceptance (operator-run)

Repository tests validate source behavior only. They do not prove that a live Antigravity App, CLI or IDE registers the hook, loads a Skill or selects it for a task.

1. Keep PILAH in on-demand; verify no Skill hint is injected.
2. Enable always-on; confirm the installed plugin exposes the PreInvocation and PostToolUse hooks.
3. In an authorized workspace, test one high-confidence English task and one Indonesian task. Confirm only relevant Skills are hinted.
4. Repeat the same task in the same conversation; the same fingerprint must not be injected twice.
5. Change the task to require a different Skill; verify the second distinct fingerprint is injected and a third distinct recommendation is suppressed.
6. In the same authorized workspace, let Antigravity read a complete SKILL.md; verify the workspace-scoped usage count increases. A ranged read, ordinary file, failed read, or IsSkillFile: false event must not increase it.
7. Test one Skill from a plugin, one from the CLI-only directory, and one from a personal manifest. Verify source categories and namespaced plugin Skill names. Confirm manual-only Skills are not auto-recommended.
8. Switch to on-demand; verify no new recommendation or usage is recorded. Re-enable always-on, revoke workspace authorization, and verify both stop.
9. Repeat in App, CLI and IDE. Record host version, event name, hook registration, result, and before/after usage count. Do not include prompts, Skill bodies, credentials, or absolute paths.

A recommendation is not proof of activation. A successful, un-ranged view_file event for a validated SKILL.md proves only that the host completed a full-file read; it does not prove task quality or that the instructions were followed. If a host surface does not emit the documented event shape, leave that surface unverified rather than inferring usage.
