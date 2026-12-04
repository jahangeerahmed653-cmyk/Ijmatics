-- Ijmatics staging D1 baseline schema.
-- Generic document paths preserve the existing Firestore collection/subcollection model.
-- Access control is enforced in the JanAI Worker before every D1 read/write.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  path TEXT PRIMARY KEY,
  collection TEXT NOT NULL,
  document_id TEXT NOT NULL,
  parent_path TEXT,
  data_json TEXT NOT NULL CHECK (json_valid(data_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_documents_collection_updated
  ON documents(collection, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_parent
  ON documents(parent_path);
CREATE INDEX IF NOT EXISTS idx_documents_collection_docid
  ON documents(collection, document_id);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  document_path TEXT,
  created_at TEXT NOT NULL,
  details_json TEXT CHECK (details_json IS NULL OR json_valid(details_json))
);

CREATE INDEX IF NOT EXISTS idx_audit_actor_created
  ON audit_log(actor_uid, created_at DESC);

INSERT OR IGNORE INTO schema_migrations(version, name, applied_at)
VALUES (1, 'baseline_documents_and_audit', datetime('now'));
