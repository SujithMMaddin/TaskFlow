BEGIN;
-- Team accounts are intentionally independent of the existing demo workspace.
CREATE TABLE IF NOT EXISTS team_accounts (
  id uuid PRIMARY KEY,
  display_name varchar(100) NOT NULL,
  email varchar(254) UNIQUE NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS team_sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES team_accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS team_sessions_expiry_idx ON team_sessions(expires_at);
CREATE TABLE IF NOT EXISTS teams (
  id uuid PRIMARY KEY,
  name varchar(100) NOT NULL,
  created_by uuid NOT NULL REFERENCES team_accounts(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS team_members (
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES team_accounts(id),
  role varchar(10) NOT NULL CHECK(role IN ('owner','member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(team_id,account_id)
);
CREATE INDEX IF NOT EXISTS team_members_account_idx ON team_members(account_id,team_id);
CREATE TABLE IF NOT EXISTS team_invites (
  code_hash text PRIMARY KEY,
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
CREATE TABLE IF NOT EXISTS team_issues (
  id uuid PRIMARY KEY,
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  title varchar(150) NOT NULL,
  summary text NOT NULL DEFAULT '',
  assignee_id uuid,
  created_by uuid NOT NULL REFERENCES team_accounts(id),
  status varchar(20) NOT NULL DEFAULT 'todo' CHECK(status IN ('todo','in_progress','review','done')),
  progress integer NOT NULL DEFAULT 0 CHECK(progress BETWEEN 0 AND 100),
  due_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(team_id,assignee_id) REFERENCES team_members(team_id,account_id)
);
CREATE INDEX IF NOT EXISTS team_issues_team_created_idx ON team_issues(team_id,created_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS team_updates (
  id uuid PRIMARY KEY,
  issue_id uuid NOT NULL REFERENCES team_issues(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES team_accounts(id),
  kind varchar(20) NOT NULL CHECK(kind IN ('comment','progress','status','assignment','review','created')),
  body text NOT NULL,
  progress integer CHECK(progress BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS team_updates_issue_created_idx ON team_updates(issue_id,created_at DESC,id DESC);
GRANT SELECT,INSERT,UPDATE,DELETE ON team_accounts,team_sessions,teams,team_members,team_invites,team_issues,team_updates TO taskflow_app;
COMMIT;
