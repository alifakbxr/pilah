-- PILAH database schema v2; runtime reconciles existing databases transactionally.
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, canonical_path TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL, current_revision_id TEXT, indexed_revision_id TEXT);
CREATE TABLE IF NOT EXISTS revisions (id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, git_head TEXT, snapshot_sha TEXT NOT NULL, environment_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL, FOREIGN KEY(workspace_id) REFERENCES workspaces(id));
CREATE INDEX IF NOT EXISTS revisions_by_ws ON revisions(workspace_id,created_at DESC);
CREATE TABLE IF NOT EXISTS files (workspace_id TEXT NOT NULL, path TEXT NOT NULL, content_sha TEXT NOT NULL, language TEXT, bytes INTEGER NOT NULL, revision_id TEXT NOT NULL, mtime_ms REAL, ctime_ms REAL, PRIMARY KEY(workspace_id,path));
CREATE TABLE IF NOT EXISTS nodes (workspace_id TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL, file_path TEXT, line INTEGER, basis TEXT NOT NULL DEFAULT 'source', revision_id TEXT NOT NULL, PRIMARY KEY(workspace_id,id));
CREATE INDEX IF NOT EXISTS nodes_search ON nodes(workspace_id,label);
CREATE TABLE IF NOT EXISTS edges (workspace_id TEXT NOT NULL, id TEXT NOT NULL, source TEXT NOT NULL, target TEXT NOT NULL, kind TEXT NOT NULL, basis TEXT NOT NULL, state TEXT NOT NULL, source_file TEXT, revision_id TEXT NOT NULL, PRIMARY KEY(workspace_id,id));
CREATE INDEX IF NOT EXISTS edges_source ON edges(workspace_id,source);
CREATE INDEX IF NOT EXISTS edges_target ON edges(workspace_id,target);
CREATE TABLE IF NOT EXISTS evidence (id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, revision_id TEXT NOT NULL, criterion_id TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('passed','failed','blocked','inconclusive')), evidence_type TEXT NOT NULL, artifact_path TEXT NOT NULL, artifact_sha TEXT NOT NULL, metadata_json TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS evidence_lookup ON evidence(workspace_id,criterion_id,created_at DESC);
CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, revision_id TEXT NOT NULL, verdict TEXT NOT NULL, criteria_json TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS incidents (id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, title TEXT NOT NULL, root_cause TEXT NOT NULL, state TEXT NOT NULL, revision_id TEXT NOT NULL, related_paths_json TEXT NOT NULL, criteria_json TEXT NOT NULL, evidence_ids_json TEXT NOT NULL, created_at TEXT NOT NULL, signature_sha TEXT);
CREATE INDEX IF NOT EXISTS incidents_lookup ON incidents(workspace_id,created_at DESC);
CREATE INDEX IF NOT EXISTS incidents_signature ON incidents(workspace_id,signature_sha,created_at DESC);
CREATE TABLE IF NOT EXISTS hypotheses (id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, incident_id TEXT, description TEXT NOT NULL, status TEXT NOT NULL, experiment TEXT, evidence_ids_json TEXT NOT NULL, created_at TEXT NOT NULL, revision_id TEXT, parent_hypothesis_id TEXT, why_depth INTEGER NOT NULL DEFAULT 1, predicted_observation TEXT, disconfirming_test TEXT, expected_criterion_id TEXT, plan_id TEXT, assessment_json TEXT NOT NULL DEFAULT '{}', assessed_revision_id TEXT, updated_at TEXT);
CREATE INDEX IF NOT EXISTS hypotheses_incident ON hypotheses(workspace_id,incident_id,created_at DESC);
-- Append-only local experimental interpretations. Never independent causal proof.
CREATE TABLE IF NOT EXISTS rca_experiments (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  hypothesis_id TEXT NOT NULL,
  revision_id TEXT NOT NULL,
  outcome TEXT NOT NULL,
  observation TEXT NOT NULL,
  criterion_id TEXT NOT NULL,
  evidence_ids_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rca_experiments_history ON rca_experiments(workspace_id,hypothesis_id,created_at DESC);
CREATE TABLE IF NOT EXISTS telemetry (workspace_id TEXT NOT NULL, tool_name TEXT NOT NULL, action TEXT NOT NULL, raw_scope_tokens INTEGER NOT NULL DEFAULT 0, response_tokens INTEGER NOT NULL DEFAULT 0, tokens_saved INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, scan_duration_ms REAL, scan_read_files INTEGER, scan_reused_files INTEGER, scan_read_bytes INTEGER);
CREATE INDEX IF NOT EXISTS telemetry_by_ws ON telemetry(workspace_id,created_at DESC);
CREATE TABLE IF NOT EXISTS side_questions (id TEXT PRIMARY KEY, workspace_id TEXT, conversation_id TEXT NOT NULL, parent_conversation_id TEXT, title TEXT, question TEXT NOT NULL, summary TEXT, status TEXT NOT NULL DEFAULT 'resolved', transcript_path TEXT, metadata_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS side_q_conv ON side_questions(conversation_id);
CREATE INDEX IF NOT EXISTS side_q_parent ON side_questions(parent_conversation_id);
CREATE INDEX IF NOT EXISTS side_q_ws ON side_questions(workspace_id);
CREATE TABLE IF NOT EXISTS artifact_versions (id TEXT PRIMARY KEY, workspace_id TEXT, conversation_id TEXT NOT NULL, artifact_name TEXT NOT NULL, version_number INTEGER NOT NULL, content_sha TEXT NOT NULL, content TEXT NOT NULL, diff_from_previous TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS artifact_v_lookup ON artifact_versions(conversation_id, artifact_name, version_number DESC);
CREATE INDEX IF NOT EXISTS artifact_v_conv ON artifact_versions(conversation_id);
CREATE INDEX IF NOT EXISTS artifact_v_ws ON artifact_versions(workspace_id);


-- PILAH model recovery: only sanitized model/category metadata, never raw errors.
CREATE TABLE IF NOT EXISTS model_recovery_state (
  workspace_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  model_name TEXT,
  incident_category TEXT,
  incident_confidence TEXT,
  incident_at TEXT,
  notice_signature TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS model_recovery_recent ON model_recovery_state(workspace_id,updated_at DESC);
-- Checkpoints are explicit opt-in summaries, not automatic transcript copies.
CREATE TABLE IF NOT EXISTS recovery_checkpoints (
  workspace_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  revision_id TEXT,
  task_summary TEXT NOT NULL,
  completed_json TEXT NOT NULL,
  next_steps_json TEXT NOT NULL,
  decisions_json TEXT NOT NULL DEFAULT '[]',
  pending_tests_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS recovery_recent ON recovery_checkpoints(workspace_id,updated_at DESC);

-- Explicit opt-in, revision-bound acceptance plan scope for subsequent assess calls.
CREATE TABLE IF NOT EXISTS acceptance_plans (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  revision_id TEXT NOT NULL,
  manifest_sha TEXT NOT NULL,
  criteria_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(workspace_id) REFERENCES workspaces(id)
);
CREATE INDEX IF NOT EXISTS acceptance_plans_recent ON acceptance_plans(workspace_id,created_at DESC);

-- Caller-attested observed Skill usage only; no automatic host activation event is wired.
CREATE TABLE IF NOT EXISTS skill_usage (
  workspace_id TEXT NOT NULL,
  skill_name TEXT NOT NULL,
  source TEXT NOT NULL,
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK(usage_count >= 0),
  last_used_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id,skill_name),
  FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS skill_usage_recent ON skill_usage(workspace_id,last_used_at DESC);

-- Deduplicate per-conversation Skill guidance without retaining task text.
CREATE TABLE IF NOT EXISTS skill_recommendation_state (
  workspace_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  injection_count INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(workspace_id,conversation_id),
  FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS skill_recommendation_recent ON skill_recommendation_state(workspace_id,updated_at DESC);


-- Durable task identity is independent of conversation/session identity.
-- Task content is explicit bounded operational state, never transcript memory.
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  goal TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('in_progress','blocked','completed','cancelled')),
  phase TEXT NOT NULL CHECK(phase IN ('planning','research','implementation','verification','handoff')),
  version INTEGER NOT NULL CHECK(version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tasks_workspace_recent ON tasks(workspace_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS task_agents (
  task_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL UNIQUE,
  parent_conversation_id TEXT,
  role TEXT NOT NULL CHECK(role IN ('owner','worker','reviewer')),
  status TEXT NOT NULL CHECK(status IN ('active','idle','ended')),
  linked_at TEXT NOT NULL,
  PRIMARY KEY(task_id,conversation_id),
  FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS task_agents_parent ON task_agents(parent_conversation_id);
CREATE TABLE IF NOT EXISTS task_checkpoints (
  task_id TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK(sequence >= 1),
  source_revision TEXT,
  completed_json TEXT NOT NULL DEFAULT '[]',
  pending_json TEXT NOT NULL DEFAULT '[]',
  decisions_json TEXT NOT NULL DEFAULT '[]',
  acceptance_json TEXT NOT NULL DEFAULT '[]',
  next_action TEXT,
  progress_log_json TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY(task_id,sequence),
  FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS task_checkpoints_recent ON task_checkpoints(task_id,sequence DESC);

CREATE TABLE IF NOT EXISTS task_context_files (
  task_id TEXT NOT NULL,
  checkpoint_sequence INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  content_sha TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('selected','dependency')),
  bytes INTEGER NOT NULL CHECK(bytes >= 0),
  mtime_ms REAL,
  ctime_ms REAL,
  PRIMARY KEY(task_id,checkpoint_sequence,file_path),
  FOREIGN KEY(task_id,checkpoint_sequence) REFERENCES task_checkpoints(task_id,sequence) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS task_context_files_checkpoint ON task_context_files(task_id,checkpoint_sequence);

-- Metadata-only task activity from explicitly linked native conversations.
CREATE TABLE IF NOT EXISTS task_activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  checkpoint_sequence INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL CHECK(kind IN ('file_read','file_write','terminal_command')),
  tool_name TEXT NOT NULL,
  target_hash TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('completed','failed')),
  error_hash TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS task_activity_recent ON task_activity(task_id,created_at DESC);


-- Structured, append-only Checker reports. These are review assertions, not
-- task acceptance or Integrity Benchmark assurance.
CREATE TABLE IF NOT EXISTS task_reviews (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  task_version INTEGER NOT NULL CHECK(task_version >= 1),
  checkpoint_sequence INTEGER NOT NULL CHECK(checkpoint_sequence >= 1),
  plan_id TEXT NOT NULL,
  source_revision TEXT NOT NULL,
  review_context_sha TEXT NOT NULL,
  reviewer_conversation_id TEXT,
  verdict TEXT NOT NULL CHECK(verdict IN ('pass','fail','inconclusive','stale')),
  criteria_json TEXT NOT NULL,
  findings_json TEXT NOT NULL,
  manual_checks_json TEXT NOT NULL,
  surgical_scope_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY(plan_id) REFERENCES acceptance_plans(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS task_reviews_history ON task_reviews(task_id,created_at DESC);
CREATE TRIGGER IF NOT EXISTS task_reviews_no_update
BEFORE UPDATE ON task_reviews BEGIN
  SELECT RAISE(ABORT,'task_reviews are append-only');
END;

-- Normalized pointers to canonical verification runs; evidence payloads stay
-- in runs/evidence and are never duplicated in task records.
CREATE TABLE IF NOT EXISTS task_verification_links (
  workspace_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  checkpoint_sequence INTEGER NOT NULL CHECK(checkpoint_sequence >= 1),
  plan_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  source_revision TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(task_id,checkpoint_sequence,run_id),
  FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY(plan_id) REFERENCES acceptance_plans(id) ON DELETE CASCADE,
  FOREIGN KEY(run_id) REFERENCES runs(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS task_verification_links_checkpoint
  ON task_verification_links(task_id,checkpoint_sequence);


-- Enforce same-task/checkpoint/workspace relationships even if a future
-- application path bypasses the audit helper.
CREATE TRIGGER IF NOT EXISTS task_reviews_guard_insert
BEFORE INSERT ON task_reviews
WHEN NOT EXISTS (
  SELECT 1
  FROM tasks t
  JOIN task_checkpoints c ON c.task_id=t.id AND c.sequence=NEW.checkpoint_sequence
  JOIN acceptance_plans p ON p.id=NEW.plan_id
  WHERE t.id=NEW.task_id
    AND t.workspace_id=NEW.workspace_id
    AND p.workspace_id=NEW.workspace_id
)
BEGIN
  SELECT RAISE(ABORT,'task review must bind an existing task checkpoint and workspace acceptance plan');
END;

CREATE TRIGGER IF NOT EXISTS task_verification_links_guard_insert
BEFORE INSERT ON task_verification_links
WHEN NOT EXISTS (
  SELECT 1
  FROM tasks t
  JOIN task_checkpoints c ON c.task_id=t.id AND c.sequence=NEW.checkpoint_sequence
  JOIN acceptance_plans p ON p.id=NEW.plan_id
  JOIN runs r ON r.id=NEW.run_id
  WHERE t.id=NEW.task_id
    AND t.workspace_id=NEW.workspace_id
    AND p.workspace_id=NEW.workspace_id
    AND r.workspace_id=NEW.workspace_id
    AND p.revision_id=NEW.source_revision
    AND r.revision_id=NEW.source_revision
    AND c.source_revision=NEW.source_revision
)
BEGIN
  SELECT RAISE(ABORT,'task verification link must bind same-workspace task, checkpoint, plan and run revision');
END;


-- Explicit task ownership for acceptance plans used by structured Checker audits.
CREATE TABLE IF NOT EXISTS task_acceptance_plans (
  plan_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  linked_at TEXT NOT NULL,
  FOREIGN KEY(plan_id) REFERENCES acceptance_plans(id) ON DELETE CASCADE,
  FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  UNIQUE(task_id,plan_id)
);
CREATE INDEX IF NOT EXISTS task_acceptance_plans_task ON task_acceptance_plans(task_id,linked_at DESC);

CREATE TRIGGER IF NOT EXISTS task_acceptance_plans_guard_insert
BEFORE INSERT ON task_acceptance_plans
WHEN NOT EXISTS (
  SELECT 1
  FROM tasks t
  JOIN acceptance_plans p ON p.id=NEW.plan_id
  WHERE t.id=NEW.task_id
    AND t.workspace_id=NEW.workspace_id
    AND p.workspace_id=NEW.workspace_id
)
BEGIN
  SELECT RAISE(ABORT,'task acceptance plan must bind a same-workspace task and plan');
END;
