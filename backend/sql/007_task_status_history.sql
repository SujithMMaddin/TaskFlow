BEGIN;
-- Append-only status transition events. Existing rows are not backfilled because
-- tasks.updated_at also changes for unrelated edits and cannot establish history.
CREATE TABLE IF NOT EXISTS task_status_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  from_status varchar(20) NOT NULL CHECK(from_status IN ('todo','in_progress','done')),
  to_status varchar(20) NOT NULL CHECK(to_status IN ('todo','in_progress','done')),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK(from_status <> to_status)
);
CREATE INDEX IF NOT EXISTS task_status_history_task_idx
  ON task_status_history(task_id,changed_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS task_status_history_owner_date_idx
  ON task_status_history(user_id,changed_at DESC,id DESC);

CREATE OR REPLACE FUNCTION record_task_status_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO task_status_history(task_id,user_id,from_status,to_status)
    VALUES(NEW.id,NEW.user_id,OLD.status,NEW.status);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS task_status_transition ON tasks;
CREATE TRIGGER task_status_transition
  AFTER UPDATE OF status ON tasks
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION record_task_status_transition();

-- The application's current local database role may read and append events.
-- No update/delete privileges are necessary; task deletion cascades via the FK.
GRANT SELECT, INSERT ON task_status_history TO taskflow_app;
GRANT USAGE ON SEQUENCE task_status_history_id_seq TO taskflow_app;
COMMIT;
