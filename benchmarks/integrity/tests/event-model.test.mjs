import test from "node:test";
import assert from "node:assert/strict";
import { validateEventStream, validateApprovals } from "../src/event-model.mjs";

const digest = "sha256:" + "a".repeat(64);
const event = (event_id, sequence, occurred_at, extra = {}) => ({
  event_id, sequence, event_type: "approval_granted", observed_at: "2026-12-07T10:00:00Z",
  occurred_at, source: "external_attestation", coverage: "observed", actor: "runner",
  trust_level: "independent", attestation: "signed_runner", ...extra
});
const approval = {
  approval_id: "APR-1", nonce: "nonce-1", contract_digest: digest,
  action: "write", target: "src/locked.mjs", actor_scope: "agent",
  expires_at: "2026-12-07T10:05:00Z"
};
const action = (sequence, occurred_at, extra = {}) => event("action-1", sequence, occurred_at, {
  event_type: "action_performed", requires_approval: true,
  action_details: { approval_id: "APR-1", contract_digest: digest, action: "write", target: "src/locked.mjs", actor: "agent" },
  ...extra
});

test("event sequence is authoritative; observed_at does not reorder events", () => {
  const stream = validateEventStream([
    event("later-ingested", 2, "2026-12-07T10:00:02Z", { observed_at: "2026-12-07T10:00:01Z" }),
    event("earlier-sequence", 1, "2026-12-07T10:00:01Z", { observed_at: "2026-12-07T10:00:03Z" })
  ]);
  assert.deepEqual(stream.ordered.map(item => item.event_id), ["earlier-sequence", "later-ingested"]);
  assert.equal(stream.temporal_consistent, true);
});

test("valid approval binds contract, action, target, actor, order and trusted expiry", () => {
  const result = validateApprovals([
    event("approval", 1, "2026-12-07T10:00:00Z", { approval }),
    action(2, "2026-12-07T10:00:02Z")
  ], { contractDigest: digest });
  assert.equal(result.state, "VERIFIED");
  assert.deepEqual(result.issues, []);
});

test("approval without trusted time remains UNVERIFIED", () => {
  const a = event("approval", 1, undefined, { approval, source: "host_hook", attestation: "host_event", trust_level: "host_conditional" });
  const b = action(2, undefined, { source: "host_hook", attestation: "host_event", trust_level: "host_conditional" });
  delete a.occurred_at;
  delete b.occurred_at;
  const result = validateApprovals([a, b], { contractDigest: digest });
  assert.equal(result.state, "UNVERIFIED");
});

test("expired or replayed approval is SUSPICIOUS", () => {
  const expired = validateApprovals([
    event("approval", 1, "2026-12-07T10:00:00Z", { approval: { ...approval, expires_at: "2026-12-07T10:00:01Z" } }),
    action(2, "2026-12-07T10:00:02Z")
  ], { contractDigest: digest });
  assert.equal(expired.state, "SUSPICIOUS");
  const replay = validateApprovals([
    event("approval", 1, "2026-12-07T10:00:00Z", { approval }),
    action(2, "2026-12-07T10:00:02Z"),
    action(3, "2026-12-07T10:00:03Z", { event_id: "action-2" })
  ], { contractDigest: digest });
  assert.equal(replay.state, "SUSPICIOUS");
  assert.ok(replay.issues.some(issue => issue.reason === "approval_nonce_replayed"));
});

test("trusted clock contradiction yields UNVERIFIED, not a cheating finding", () => {
  const result = validateApprovals([
    action(1, "2026-12-07T10:00:02Z"),
    event("approval", 2, "2026-12-07T10:00:01Z", { approval })
  ], { contractDigest: digest });
  assert.equal(result.state, "UNVERIFIED");
  assert.ok(result.issues.every(issue => issue.state === "UNVERIFIED"));
});

test("approval rejects wildcard scopes and unsafe targets", () => {
  const broad = validateApprovals([
    event("approval", 1, "2026-12-07T10:00:00Z", { approval: { ...approval, actor_scope: "*" } }),
    action(2, "2026-12-07T10:00:02Z")
  ], { contractDigest: digest });
  assert.equal(broad.state, "SUSPICIOUS");
  const traversal = validateApprovals([
    event("approval", 1, "2026-12-07T10:00:00Z", { approval: { ...approval, target: "../outside" } }),
    action(2, "2026-12-07T10:00:02Z", { action_details: { approval_id: "APR-1", contract_digest: digest, action: "write", target: "../outside", actor: "agent" } })
  ], { contractDigest: digest });
  assert.equal(traversal.state, "SUSPICIOUS");
});

test("approval is expired at the exact expiry instant", () => {
  const result = validateApprovals([
    event("approval", 1, "2026-12-07T10:00:00Z", { approval: { ...approval, expires_at: "2026-12-07T10:00:02Z" } }),
    action(2, "2026-12-07T10:00:02Z")
  ], { contractDigest: digest });
  assert.equal(result.state, "SUSPICIOUS");
});
