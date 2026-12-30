BEGIN;
CREATE TABLE IF NOT EXISTS task_notes (
  id UUID PRIMARY KEY,
  task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  progress SMALLINT NOT NULL CHECK (progress BETWEEN 0 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS task_notes_task_created_idx ON task_notes(task_id, created_at DESC, id DESC);
CREATE TABLE IF NOT EXISTS task_attachments (
  id UUID PRIMARY KEY,
  task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  filename VARCHAR(180) NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
  content BYTEA NOT NULL CHECK (octet_length(content) = size_bytes),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS task_attachments_task_created_idx ON task_attachments(task_id, created_at DESC);
GRANT SELECT, INSERT, DELETE ON task_notes, task_attachments TO taskflow_app;
COMMIT;
