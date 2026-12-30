import type { PoolClient } from 'pg';
export const DEMO_USER = '00000000-0000-4000-8000-000000000001';
export const TASK_XP = 10;
export const HABIT_XP = 5;

// Caller holds a lock on the task/habit and writes its state in the same transaction.
// One source can have at most one active reward. Re-earning a revoked reward
// moves it to the new completion date; repeated identical writes do not move it.
export async function award(client: PoolClient, kind: 'task' | 'habit', source: string, points: number) {
  await client.query(`INSERT INTO expedition_rewards (user_id, kind, source_key, points)
    VALUES ($1,$2,$3,$4) ON CONFLICT (user_id,kind,source_key)
    DO UPDATE SET revoked_at=NULL, earned_on=CURRENT_DATE, earned_at=now()
    WHERE expedition_rewards.revoked_at IS NOT NULL`, [DEMO_USER,kind,source,points]);
}
export async function revoke(client: PoolClient, kind: 'task' | 'habit', source: string) {
  await client.query(`UPDATE expedition_rewards SET revoked_at=now()
    WHERE user_id=$1 AND kind=$2 AND source_key=$3 AND revoked_at IS NULL`,[DEMO_USER,kind,source]);
}
