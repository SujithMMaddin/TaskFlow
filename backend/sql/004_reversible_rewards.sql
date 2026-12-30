BEGIN;
-- Keep one row per source. An active reward is represented by revoked_at IS NULL.
ALTER TABLE expedition_rewards ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;
-- Repair previous permanent rewards when their source is no longer complete.
-- Do not award historic pre-expedition completions retroactively.
UPDATE expedition_rewards r
SET revoked_at = now()
WHERE r.kind = 'task' AND r.revoked_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.id::text=r.source_key
      AND t.user_id=r.user_id AND t.status='done');
UPDATE expedition_rewards r
SET revoked_at = now()
WHERE r.kind = 'habit' AND r.revoked_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM habit_entries e JOIN habits h
      ON h.id=e.habit_id AND h.user_id=e.user_id
      WHERE e.user_id=r.user_id
        AND e.habit_id::text||':'||to_char(e.logged_on,'YYYY-MM-DD')=r.source_key
        AND e.value>=h.target);
CREATE INDEX IF NOT EXISTS expedition_rewards_active_day_idx
ON expedition_rewards(user_id, earned_on) WHERE revoked_at IS NULL;
-- ON CONFLICT update and revocation are allowed, but not physical deletion.
GRANT UPDATE (revoked_at, earned_on, earned_at) ON expedition_rewards TO taskflow_app;
COMMIT;
