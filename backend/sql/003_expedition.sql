BEGIN;
-- Additive migration. No existing user tasks are rewritten or deleted.
CREATE TABLE IF NOT EXISTS habits (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  name VARCHAR(100) NOT NULL CHECK (char_length(trim(name)) > 0),
  unit VARCHAR(16) NOT NULL CHECK (unit IN ('glasses','pages','minutes','times')),
  target INTEGER NOT NULL CHECK (target BETWEEN 1 AND 1000),
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id,id)
);
CREATE INDEX IF NOT EXISTS habits_user_active_idx ON habits(user_id, created_at) WHERE archived_at IS NULL;
CREATE TABLE IF NOT EXISTS habit_entries (
  user_id UUID NOT NULL,
  habit_id UUID NOT NULL,
  logged_on DATE NOT NULL,
  value INTEGER NOT NULL CHECK (value BETWEEN 0 AND 10000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, habit_id, logged_on),
  FOREIGN KEY (user_id,habit_id) REFERENCES habits(user_id,id)
);
CREATE TABLE IF NOT EXISTS expedition_rewards (
  user_id UUID NOT NULL REFERENCES users(id),
  kind VARCHAR(16) NOT NULL CHECK (kind IN ('task','habit')),
  source_key TEXT NOT NULL,
  earned_on DATE NOT NULL DEFAULT CURRENT_DATE,
  points INTEGER NOT NULL CHECK (points > 0),
  earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id,kind,source_key)
);
CREATE INDEX IF NOT EXISTS expedition_rewards_day_idx ON expedition_rewards(user_id, earned_on);
CREATE INDEX IF NOT EXISTS tasks_user_due_active_idx ON tasks(user_id,due_date) WHERE status <> 'done';
GRANT SELECT, INSERT, UPDATE ON habits, habit_entries TO taskflow_app;
GRANT SELECT, INSERT ON expedition_rewards TO taskflow_app;
COMMIT;
