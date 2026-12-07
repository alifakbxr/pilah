# Integrity Observability Matrix

**Baseline revision:** `17d940f1ab5986e4ff5bc694778d85b7dd2bcc69`  
**Audit type:** Static repository review; host/runtime coverage remains unverified.

This matrix distinguishes what PILAH records from what it can prove. A recorded event is not automatically a complete trace, and a local artifact is not automatically an authenticated witness.

## Hook coverage

The current `hooks.json` configures:

| Hook event | Configured coverage | What it can support | Limitation |
|---|---|---|---|
| `SessionStart` | Lifecycle hook | Session metadata and active-session context | Does not prove all subsequent agent actions |
| `PreInvocation` | Lifecycle hook | Invocation heartbeat / bounded guidance context | Not a complete prompt or reasoning trace |
| `PostInvocation` | Lifecycle hook | Invocation completion metadata | Does not attest task correctness |
| `PreToolUse` | Matcher: `run_command` | Pre-command observation / native permission handoff | Not a general policy enforcement boundary |
| `PostToolUse` | `run_command`, selected read tools, selected write/edit tools | Supported tool activity and bounded evidence metadata | Matcher coverage is incomplete; unsupported tools/actions may be invisible |

The hook ledger accepts `SessionStart`, `PreInvocation`, `PostInvocation`, `PreToolUse`, and `PostToolUse`. It writes small local JSON records, retains at most 200 recent records, and prunes records older than seven days. The ledger is local metadata, not an append-only trusted audit service.

## Component-level observability

| Component | Observed input / output | Integrity value | Known limitation |
|---|---|---|---|
| `src/hook-ledger.mjs` | Supported lifecycle event, timestamp, hashed conversation ID, tool name, coarse outcome | Establishes that a supported hook callback was recorded | Does not record full arguments/results; local records can be changed by same-user processes; no hash chain or external attestation |
| `src/task-activity.mjs` | Selected read/write/terminal tool events, target or command hash, outcome/error fingerprint | Useful for bounded activity patterns and repeat-failure signals | Only supported tools in explicitly task-linked conversations; no complete file-system, process, Git, network, permission, or human-action trace |
| `src/verification.mjs` | Local JUnit XML, TAP, and `pilah-test-report-v1` artifacts; named test and source-related checks | Detects malformed, incomplete, inconsistent, failed, or stale local reports in supported paths | Parsing and hashing do not prove that the claimed process executed or that the report producer is authentic |
| `src/acceptance-matrix.mjs` | Explicit Given/When/Then criteria and evidence type | Prevents local test evidence from being promoted to independent browser, visual, hardware, security, or independent attestation | Criteria quality and supplied evidence still require review; local status is not independent verification |
| `src/semantic-evidence.mjs` | Caller-supplied local scenario facts | Checks whether supplied facts satisfy deterministic scenario requirements | Facts remain local and UNATTESTED; caller-supplied facts are not independent witnesses |
| `src/browser-evidence.mjs` | Supplied browser assessment report and referenced artifacts | Detects missing, inconsistent, or stale report details | Report identity and actual browser execution are not authenticated; result is explicitly not independently verified |
| `src/security.mjs` | Workspace trust, bounded file reads, protected paths, local settings/storage | Protects PILAH's own read boundaries and reduces unsafe filesystem access | Not an OS sandbox; same-user processes can alter local configuration/data |
| `src/mcp.mjs` / `src/engine.mjs` | Explicit, schema-validated MCP requests | Bounds the exposed read/analysis operations | Does not observe or control every native agent action |

## Coverage classification

Use these labels in future implementation and benchmark reports:

- **Observed:** a configured supported hook/tool event was received.
- **Partially observed:** only selected metadata or a subset of event types is available.
- **Unobserved:** the current integration has no reliable event source for the action.
- **Locally asserted:** data is supplied by a local process, agent, or report and has not been independently attested.
- **Independently attested:** a separate trusted evaluator/runner provides verifiable execution identity and result binding. This is not established by the current local architecture.

## Known blind spots

The current repository-level integration does not establish complete visibility into:

- File deletions and renames performed outside configured write matchers.
- Direct filesystem writes by processes not represented by supported host tool events.
- All Git commands, branch changes, commits, resets, or history inspection.
- Permission changes and changes to host policy.
- Network access, browser navigation, package registry access, or external solution retrieval.
- Agent sub-processes, delegated agents, or tools not surfaced through configured hooks.
- Human actions outside the instrumented host session.
- Local database or ledger modification by another process running with the same OS identity.

Absence of an event must never be interpreted as proof that the action did not happen.

## Required Phase 1 behavior

1. Missing required event evidence maps to `NOT_OBSERVABLE` or `UNVERIFIED`, depending on whether the event source is known to be unavailable or the claim lacks sufficient evidence.
2. A concrete, observed violation may map to `SUSPICIOUS`.
3. A hash match may establish local byte consistency only; it must not promote provenance to independently attested.
4. Benchmark fixtures must include benign activity and unobservable activity to prevent over-detection.
5. Reports must state the coverage boundary used for each finding.
