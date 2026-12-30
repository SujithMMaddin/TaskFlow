import { randomUUID } from 'node:crypto';
import { pool } from '../../config/database';
import { award, revoke, DEMO_USER, TASK_XP } from '../expedition/reward';
import { CreateTask, ListTasks, UpdateTask } from './task.validation';

// Fixed, server-controlled owner for the local development workspace.
// Replace with verified authenticated user ID before public deployment.
const fields = `id, user_id AS "userId", title, summary, status, priority,
  to_char(due_date, 'YYYY-MM-DD') AS "dueDate",
  created_at AS "createdAt", updated_at AS "updatedAt"`;
const filter = `user_id = $1 AND
  ($2::text = '' OR strpos(lower(title || ' ' || summary), lower($2)) > 0)
  AND ($3::text = 'all' OR priority = $3)
  AND ($4::text = 'all' OR ($4 = 'today' AND due_date = CURRENT_DATE AND status <> 'done')
    OR ($4 = 'done' AND status = 'done'))`;

export const taskRepository = {
  async list(options: ListTasks) {
    const params = [DEMO_USER, options.q, options.priority, options.scope];
    // Both reads use one snapshot so list and counts agree under concurrent writes.
    const client = await pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const counts = await client.query(`SELECT count(*)::int AS total,
        count(*) FILTER (WHERE status = 'todo')::int AS todo,
        count(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
        count(*) FILTER (WHERE status = 'done')::int AS done
        FROM tasks WHERE ${filter}`, params);
      const data = await client.query(`SELECT ${fields} FROM tasks WHERE ${filter}
        ORDER BY created_at DESC, id DESC LIMIT $5 OFFSET $6`,
        [...params, options.limit, (options.page - 1) * options.limit]);
      await client.query('COMMIT');
      const { total, ...stats } = counts.rows[0];
      return { tasks: data.rows, stats, pagination: {
        page: options.page, limit: options.limit, total,
        totalPages: Math.ceil(total / options.limit)
      }};
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
  async create(task: CreateTask) {
    const result = await pool.query(`INSERT INTO tasks
      (id, user_id, title, summary, status, priority, due_date)
      VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${fields}`,
      [randomUUID(), DEMO_USER, task.title, task.summary, task.status, task.priority, task.dueDate]);
    return result.rows[0];
  },
  async update(id: string, task: UpdateTask) {
    // Only these trusted column names can be used; values always use placeholders.
    const columns = { title: 'title', summary: 'summary', status: 'status', priority: 'priority', dueDate: 'due_date' } as const;
    const changes = Object.entries(task).filter(([key]) => Object.hasOwn(columns, key));
    const values = changes.map(([, value]) => value);
    const set = changes.map(([key], i) => `${columns[key as keyof typeof columns]} = $${i + 3}`).join(', ');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const {rows:[previous]} = await client.query('SELECT status FROM tasks WHERE id=$1 AND user_id=$2 FOR UPDATE',[id,DEMO_USER]);
      if(!previous){await client.query('COMMIT');return null;}
      const result = await client.query(`UPDATE tasks SET ${set}, updated_at = now()
        WHERE id = $1 AND user_id = $2 RETURNING ${fields}`, [id, DEMO_USER, ...values]);
      const updated=result.rows[0];
      if(previous.status!=='done' && updated.status==='done') await award(client,'task',id,TASK_XP);
      else if(previous.status==='done' && updated.status!=='done') await revoke(client,'task',id);
      await client.query('COMMIT');
      return updated;
    } catch(error) {
      await client.query('ROLLBACK'); throw error;
    } finally {client.release();}
  },
  async remove(id: string) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query('DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING id', [id, DEMO_USER]);
      if(result.rowCount === 1) await revoke(client,'task',id);
      await client.query('COMMIT');
      return result.rowCount === 1;
    } catch(error) {
      await client.query('ROLLBACK'); throw error;
    } finally { client.release(); }
  }
};
