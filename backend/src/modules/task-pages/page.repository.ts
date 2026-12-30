import { randomUUID } from 'node:crypto';
import { pool } from '../../config/database';
import { TaskNotFound } from '../tasks/task.service';

// Local demo owner; replace with authenticated principal in every repository before deployment.
const OWNER = '00000000-0000-4000-8000-000000000001';
const taskFields = `id, user_id AS "userId", title, summary, status, priority,
  to_char(due_date, 'YYYY-MM-DD') AS "dueDate", created_at AS "createdAt", updated_at AS "updatedAt"`;
const noteFields = 'id, body, progress, created_at AS "createdAt"';
const fileFields = 'id, filename, size_bytes AS "sizeBytes", created_at AS "createdAt"';
export class AttachmentLimit extends Error {}
export const pageRepository = {
  async get(id: string, page: number) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const task = (await client.query(`SELECT ${taskFields} FROM tasks WHERE id=$1 AND user_id=$2`, [id, OWNER])).rows[0];
      if (!task) throw new TaskNotFound('Task page not found');
      const notes = (await client.query(`SELECT ${noteFields} FROM task_notes WHERE task_id=$1 ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET $2`, [id, (page - 1)*20])).rows;
      const count = (await client.query('SELECT count(*)::int AS total FROM task_notes WHERE task_id=$1', [id])).rows[0].total;
      const latest = (await client.query('SELECT progress FROM task_notes WHERE task_id=$1 ORDER BY created_at DESC, id DESC LIMIT 1', [id])).rows[0];
      const files = (await client.query(`SELECT ${fileFields} FROM task_attachments WHERE task_id=$1 ORDER BY created_at DESC, id DESC`, [id])).rows;
      await client.query('COMMIT');
      return { task, notes, files, progress: latest?.progress ?? 0, pagination: { page, total: count, totalPages: Math.ceil(count/20) } };
    } catch (err) { await client.query('ROLLBACK'); throw err; } finally { client.release(); }
  },
  async note(id: string, body: string, progress: number) {
    const result = await pool.query(`INSERT INTO task_notes(id, task_id, body, progress)
      SELECT $1, id, $2, $3 FROM tasks WHERE id=$4 AND user_id=$5 RETURNING ${noteFields}`, [randomUUID(), body, progress, id, OWNER]);
    if (!result.rows[0]) throw new TaskNotFound('Task page not found');
    return result.rows[0];
  },
  async attach(id: string, name: string, data: Buffer) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize attachment creation for this task so concurrent uploads cannot bypass the cap.
      const exists = (await client.query('SELECT id FROM tasks WHERE id=$1 AND user_id=$2 FOR UPDATE', [id, OWNER])).rows[0];
      if (!exists) throw new TaskNotFound('Task page not found');
      const count = (await client.query('SELECT count(*)::int AS total FROM task_attachments WHERE task_id=$1', [id])).rows[0].total;
      if (count >= 10) throw new AttachmentLimit('A task can have at most 10 attachments');
      const result = await client.query(`INSERT INTO task_attachments(id, task_id, filename, size_bytes, content)
        VALUES ($1,$2,$3,$4,$5) RETURNING ${fileFields}`, [randomUUID(),id,name,data.length,data]);
      await client.query('COMMIT');
      return result.rows[0];
    } catch (err) { await client.query('ROLLBACK'); throw err; } finally { client.release(); }
  },
  async download(id: string, fileId: string) {
    const result = await pool.query('SELECT a.filename, a.content FROM task_attachments a JOIN tasks t ON t.id=a.task_id WHERE a.id=$1 AND t.id=$2 AND t.user_id=$3', [fileId,id,OWNER]);
    if (!result.rows[0]) throw new TaskNotFound('Attachment not found');
    return result.rows[0];
  },
  async remove(id: string, fileId: string) {
    const result = await pool.query('DELETE FROM task_attachments a USING tasks t WHERE a.task_id=t.id AND a.id=$1 AND t.id=$2 AND t.user_id=$3', [fileId,id,OWNER]);
    if (result.rowCount !== 1) throw new TaskNotFound('Attachment not found');
  }
};
