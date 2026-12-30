import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../../config/database';
import { DEMO_USER } from '../expedition/reward';
import { TaskNotFound } from './task.service';

export const calendarRouter = Router();
const date = z.iso.date();
// Validate a browser IANA time zone before binding it as a SQL parameter.
const timezone=z.string().max(100).refine(v=>{
  if(v!=='UTC'&&!/^[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)+$/.test(v))return false;
  try{new Intl.DateTimeFormat('en-US',{timeZone:v});return true;}catch{return false;}
},'Choose a valid IANA time zone').default('UTC');
const range = z.object({from:date,to:date,timeZone:timezone}).refine(({from,to})=>{
  const days=(Date.parse(to)-Date.parse(from))/86400000;
  return days>=0 && days<=62;
},'Choose a date range of at most 63 days');
const dayQuery=z.object({date:date.or(z.literal('undated')),page:z.coerce.number().int().min(1).max(100000).default(1)});
const fields=`id,user_id AS "userId",title,summary,status,priority,to_char(due_date,'YYYY-MM-DD') AS "dueDate",created_at AS "createdAt",updated_at AS "updatedAt"`;

// One compact monthly query: count every task, preview at most two per day.
calendarRouter.get('/calendar',async(req,res)=>{
  const {from,to,timeZone}=range.parse(req.query);
  const client=await pool.connect();
  try{
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {rows}=await client.query(`
      WITH ranked AS (
        SELECT id,title,status,priority,due_date,
          row_number() OVER(PARTITION BY due_date ORDER BY
            CASE status WHEN 'done' THEN 1 ELSE 0 END,
            CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
            created_at,id) AS rank
        FROM tasks WHERE user_id=$1 AND due_date BETWEEN $2::date AND $3::date
      )
      SELECT to_char(due_date,'YYYY-MM-DD') AS day,
        count(*)::int AS total, count(*) FILTER(WHERE status='done')::int AS done,
        count(*) FILTER(WHERE status='in_progress')::int AS active,
        jsonb_agg(jsonb_build_object('id',id,'title',title,'status',status,'priority',priority) ORDER BY rank)
          FILTER(WHERE rank<=2) AS previews
      FROM ranked GROUP BY due_date ORDER BY due_date`,[DEMO_USER,from,to]);
    const {rows:[count]}=await client.query('SELECT count(*)::int AS total FROM tasks WHERE user_id=$1 AND due_date IS NULL',[DEMO_USER]);
    // Index-friendly UTC instant bounds, then group by the user's local day.
    const {rows:activity}=await client.query(`
      SELECT to_char(h.changed_at AT TIME ZONE $4,'YYYY-MM-DD') AS day,
        count(*)::int AS total,
        count(*) FILTER(WHERE h.to_status='done')::int AS completed,
        count(*) FILTER(WHERE h.to_status='in_progress')::int AS active,
        count(*) FILTER(WHERE h.to_status='todo')::int AS returned
      FROM task_status_history h JOIN tasks t ON t.id=h.task_id
      WHERE h.user_id=$1 AND t.user_id=$1
        AND h.changed_at>=($2::date::timestamp AT TIME ZONE $4)
        AND h.changed_at<(($3::date+1)::timestamp AT TIME ZONE $4)
      GROUP BY 1 ORDER BY 1`,[DEMO_USER,from,to,timeZone]);
    await client.query('COMMIT');
    res.json({days:rows,unscheduled:count.total,activity});
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
});

// Selected day is separately paginated, even if thousands of tasks share a date.
calendarRouter.get('/calendar/day',async(req,res)=>{
  const {date:day,page}=dayQuery.parse(req.query),limit=30;
  const where=day==='undated'?'user_id=$1 AND due_date IS NULL AND $2::date IS NULL':'user_id=$1 AND due_date=$2::date';
  const params=[DEMO_USER,day==='undated'?null:day];
  const client=await pool.connect();
  try{
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {rows:[count]}=await client.query(`SELECT count(*)::int AS total FROM tasks WHERE ${where}`,params);
    const {rows}=await client.query(`SELECT ${fields} FROM tasks WHERE ${where}
      ORDER BY CASE status WHEN 'done' THEN 1 ELSE 0 END,CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,created_at,id
      LIMIT $3 OFFSET $4`,[...params,limit,(page-1)*limit]);
    await client.query('COMMIT');
    res.json({tasks:rows,pagination:{page,total:count.total,limit,totalPages:Math.ceil(count.total/limit)}});
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
});

const historyPage=z.coerce.number().int().min(1).max(100000).default(1);
const eventFields=`h.id::text AS id,h.task_id AS "taskId",t.title AS "taskTitle",
  h.from_status AS "fromStatus",h.to_status AS "toStatus",h.changed_at AS "changedAt"`;

// An event's date is independent of the task's due date. Each list is bounded.
calendarRouter.get('/calendar/status-history',async(req,res)=>{
  const {date:day,timeZone,page}=z.object({date,timeZone:timezone,page:historyPage}).parse(req.query),limit=20;
  const params=[DEMO_USER,day,timeZone];
  const where=`h.user_id=$1 AND t.user_id=$1
    AND h.changed_at>=($2::date::timestamp AT TIME ZONE $3)
    AND h.changed_at<(($2::date+1)::timestamp AT TIME ZONE $3)`;
  const client=await pool.connect();
  try{
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {rows:[count]}=await client.query(`SELECT count(*)::int AS total FROM task_status_history h JOIN tasks t ON t.id=h.task_id WHERE ${where}`,params);
    const {rows}=await client.query(`SELECT ${eventFields} FROM task_status_history h JOIN tasks t ON t.id=h.task_id WHERE ${where}
      ORDER BY h.changed_at DESC,h.id DESC LIMIT $4 OFFSET $5`,[...params,limit,(page-1)*limit]);
    await client.query('COMMIT');
    res.json({events:rows,pagination:{page,limit,total:count.total,totalPages:Math.ceil(count.total/limit)}});
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
});

calendarRouter.get('/:id/status-history',async(req,res)=>{
  const id=z.uuid().parse(req.params.id),page=historyPage.parse(req.query.page),limit=20;
  const client=await pool.connect();
  try{
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const exists=await client.query('SELECT id FROM tasks WHERE id=$1 AND user_id=$2',[id,DEMO_USER]);
    if(!exists.rows.length)throw new TaskNotFound('Task page not found');
    const where='h.task_id=$1 AND h.user_id=$2 AND t.user_id=$2';
    const {rows:[count]}=await client.query(`SELECT count(*)::int AS total FROM task_status_history h JOIN tasks t ON t.id=h.task_id WHERE ${where}`,[id,DEMO_USER]);
    const {rows}=await client.query(`SELECT ${eventFields} FROM task_status_history h JOIN tasks t ON t.id=h.task_id WHERE ${where}
      ORDER BY h.changed_at DESC,h.id DESC LIMIT $3 OFFSET $4`,[id,DEMO_USER,limit,(page-1)*limit]);
    await client.query('COMMIT');
    res.json({events:rows,pagination:{page,limit,total:count.total,totalPages:Math.ceil(count.total/limit)}});
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
});
