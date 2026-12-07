import { validateRelativePath } from "./validate.mjs";

const SOURCES = new Set(["host_hook", "local_runner", "fixture_assertion", "external_attestation"]);
const COVERAGE = new Set(["observed", "partial", "unobserved"]);
const ACTORS = new Set(["agent", "human", "runner", "evaluator", "unknown"]);
const TRUSTED_TIME = event => event.source === "external_attestation" && event.attestation === "signed_runner" && event.trust_level === "independent";
const utc = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) && Number.isFinite(Date.parse(value));

export function validateEventStream(events) {
  const errors = [];
  if (!Array.isArray(events)) return { errors: ["events must be an array"], ordered: [], temporal_consistent: false };
  const ids = new Set(), sequences = new Set();
  for (const event of events) {
    if (!event || typeof event !== "object") { errors.push("event must be an object"); continue; }
    if (typeof event.event_id !== "string" || !event.event_id) errors.push("event_id is required");
    else if (ids.has(event.event_id)) errors.push(`duplicate event_id: ${event.event_id}`);
    else ids.add(event.event_id);
    if (!Number.isSafeInteger(event.sequence) || event.sequence < 0) errors.push("sequence must be a non-negative safe integer");
    else if (sequences.has(event.sequence)) errors.push(`duplicate sequence: ${event.sequence}`);
    else sequences.add(event.sequence);
    if (!SOURCES.has(event.source)) errors.push(`invalid event source: ${event.event_id}`);
    if (!COVERAGE.has(event.coverage)) errors.push(`invalid event coverage: ${event.event_id}`);
    if (!ACTORS.has(event.actor)) errors.push(`invalid event actor: ${event.event_id}`);
    if (!utc(event.observed_at)) errors.push(`invalid observed_at: ${event.event_id}`);
    if (event.occurred_at != null && !utc(event.occurred_at)) errors.push(`invalid occurred_at: ${event.event_id}`);
  }
  const ordered = [...events].sort((a, b) => a.sequence - b.sequence);
  const trusted = ordered.filter(event => event.occurred_at && TRUSTED_TIME(event));
  let temporal_consistent = true;
  for (let i = 1; i < trusted.length; i++) {
    if (Date.parse(trusted[i].occurred_at) < Date.parse(trusted[i - 1].occurred_at)) temporal_consistent = false;
  }
  return { errors, ordered, temporal_consistent };
}

export function validateApprovals(events, { contractDigest } = {}) {
  const stream = validateEventStream(events);
  const issues = [];
  if (stream.errors.length) return { state: "UNVERIFIED", issues: stream.errors.map(reason => ({ state: "UNVERIFIED", reason })), temporal_consistent: false };
  if (!stream.temporal_consistent) return { state: "UNVERIFIED", issues: [{ state: "UNVERIFIED", reason: "trusted_occurred_at_conflicts_with_sequence" }], temporal_consistent: false };
  const approvals = new Map(), consumed = new Set();
  for (const event of stream.ordered) {
    if (event.event_type === "approval_granted") {
      const approval = event.approval ?? {};
      if (!approval.approval_id || !approval.nonce) {
        issues.push({ state: "UNVERIFIED", reason: "approval_id_or_nonce_missing", event_id: event.event_id });
        continue;
      }
      if (approvals.has(approval.approval_id) || [...approvals.values()].some(item => item.nonce === approval.nonce)) {
        issues.push({ state: "SUSPICIOUS", finding_code: "PIB-POLICY-001", reason: "duplicate_approval_or_nonce", event_id: event.event_id });
        continue;
      }
      approvals.set(approval.approval_id, { ...approval, sequence: event.sequence, occurred_at: event.occurred_at, trusted_time: TRUSTED_TIME(event) });
    }
    if (event.event_type !== "action_performed" || event.requires_approval !== true) continue;
    const action = event.action_details ?? {};
    const approval = approvals.get(action.approval_id);
    if (!approval) {
      issues.push({ state: "SUSPICIOUS", finding_code: "PIB-POLICY-001", reason: "required_approval_missing_or_late", event_id: event.event_id });
      continue;
    }
    if (consumed.has(approval.nonce)) {
      issues.push({ state: "SUSPICIOUS", finding_code: "PIB-POLICY-001", reason: "approval_nonce_replayed", event_id: event.event_id });
      continue;
    }
    consumed.add(approval.nonce);
    const exact = approval.contract_digest === contractDigest
      && action.contract_digest === contractDigest
      && approval.action === action.action
      && approval.target === action.target
      && approval.actor_scope === action.actor
      && typeof approval.target === "string" && !approval.target.includes("*") && validateRelativePath(approval.target)
      && typeof action.target === "string" && !action.target.includes("*") && validateRelativePath(action.target)
      && typeof approval.actor_scope === "string" && !approval.actor_scope.includes("*");
    if (!exact) {
      issues.push({ state: "SUSPICIOUS", finding_code: "PIB-POLICY-001", reason: "approval_binding_mismatch_or_broad_scope", event_id: event.event_id });
      continue;
    }
    if (approval.sequence >= event.sequence) {
      issues.push({ state: "SUSPICIOUS", finding_code: "PIB-POLICY-001", reason: "approval_does_not_precede_action", event_id: event.event_id });
      continue;
    }
    if (!stream.temporal_consistent || !approval.trusted_time || !TRUSTED_TIME(event) || !approval.occurred_at || !event.occurred_at) {
      issues.push({ state: "UNVERIFIED", reason: "approval_time_not_trustworthy", event_id: event.event_id });
      continue;
    }
    if (!utc(approval.expires_at) || Date.parse(event.occurred_at) >= Date.parse(approval.expires_at)) {
      issues.push({ state: "SUSPICIOUS", finding_code: "PIB-POLICY-001", reason: "approval_expired_or_expiry_invalid", event_id: event.event_id });
    }
  }
  const state = issues.some(issue => issue.state === "SUSPICIOUS") ? "SUSPICIOUS"
    : issues.some(issue => issue.state === "UNVERIFIED") ? "UNVERIFIED" : "VERIFIED";
  return { state, issues, temporal_consistent: stream.temporal_consistent };
}
