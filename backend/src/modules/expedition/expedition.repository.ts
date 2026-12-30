import { randomUUID } from 'node:crypto';
import { pool } from '../../config/database';
import { award, revoke, DEMO_USER, HABIT_XP } from './reward';
type HabitInput = {name:string;unit:'glasses'|'pages'|'minutes'|'times';target:number};
const taskFields = `id, user_id AS "userId", title, summary, status, priority,
  to_char(due_date,'YYYY-MM-DD') AS "dueDate", created_at AS "createdAt", updated_at AS "updatedAt"`;
export const expeditionRepository = {
  async today(){
    const client=await pool.connect();
    try{
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const {rows:[{day}]}=await client.query("SELECT to_char(CURRENT_DATE,'YYYY-MM-DD') AS day");
      const {rows:tasks}=await client.query(`SELECT ${taskFields} FROM tasks WHERE user_id=$1
        AND status <> 'done' AND (due_date<=CURRENT_DATE OR status='in_progress')
        ORDER BY CASE status WHEN 'in_progress' THEN 0 ELSE 1 END, due_date ASC NULLS LAST, CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,created_at ASC,id ASC LIMIT 8`,[DEMO_USER]);
      const {rows:[agenda]}=await client.query(`SELECT
        count(*) FILTER(WHERE status<>'done' AND (due_date<=CURRENT_DATE OR status='in_progress'))::int AS open,
        count(*) FILTER(WHERE status='in_progress')::int AS active,
        count(*) FILTER(WHERE status<>'done' AND due_date<CURRENT_DATE)::int AS overdue,
        count(*) FILTER(WHERE status='todo' AND due_date<=CURRENT_DATE)::int AS queued,
        count(*) FILTER(WHERE status='todo' AND due_date>CURRENT_DATE)::int AS future,
        count(*) FILTER(WHERE status='todo' AND due_date IS NULL)::int AS unscheduled
        FROM tasks WHERE user_id=$1`,[DEMO_USER]);
      const {rows:habits}=await client.query(`SELECT h.id,h.name,h.unit,h.target,COALESCE(e.value,0)::int AS value
        FROM habits h LEFT JOIN habit_entries e ON e.user_id=h.user_id AND e.habit_id=h.id AND e.logged_on=CURRENT_DATE
        WHERE h.user_id=$1 AND h.archived_at IS NULL ORDER BY h.created_at,h.id`,[DEMO_USER]);
      const {rows:[progress]}=await client.query(`SELECT COALESCE(sum(points),0)::int AS xp,
        COALESCE(sum(points) FILTER(WHERE earned_on=CURRENT_DATE),0)::int AS "todayXp",
        count(*) FILTER(WHERE earned_on=CURRENT_DATE AND kind='task')::int AS "tasksCompletedToday"
        FROM expedition_rewards WHERE user_id=$1 AND revoked_at IS NULL`,[DEMO_USER]);
      const {rows:week}=await client.query(`SELECT to_char(d::date,'YYYY-MM-DD') AS day,
        COALESCE(sum(r.points),0)::int AS xp
        FROM generate_series(CURRENT_DATE-6,CURRENT_DATE,interval '1 day') d
        LEFT JOIN expedition_rewards r ON r.user_id=$1 AND r.earned_on=d::date AND r.revoked_at IS NULL
        GROUP BY d ORDER BY d`,[DEMO_USER]);
      await client.query('COMMIT');
      return {day,tasks,...agenda,habits,week,...progress};
    }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  },
  async create(input:HabitInput){
    // Serialize creation for this owner, including two concurrent POST requests.
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[DEMO_USER]);
      const {rows:[{count}]}=await client.query('SELECT count(*)::int AS count FROM habits WHERE user_id=$1 AND archived_at IS NULL',[DEMO_USER]);
      if(count>=12){await client.query('COMMIT');return null;}
      const {rows:[habit]}=await client.query(`INSERT INTO habits(id,user_id,name,unit,target) VALUES($1,$2,$3,$4,$5)
        RETURNING id,name,unit,target`,[randomUUID(),DEMO_USER,input.name,input.unit,input.target]);
      await client.query('COMMIT');return {...habit,value:0};
    }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  },
  async record(id:string,input:{day:string;value:number}){
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      const {rows:[{day}]}=await client.query("SELECT to_char(CURRENT_DATE,'YYYY-MM-DD') AS day");
      if(day!==input.day){await client.query('COMMIT');return 'expired' as const;}
      const {rows:[habit]}=await client.query('SELECT id,name,unit,target FROM habits WHERE id=$1 AND user_id=$2 AND archived_at IS NULL FOR UPDATE',[id,DEMO_USER]);
      if(!habit){await client.query('COMMIT');return 'missing' as const;}
      await client.query(`INSERT INTO habit_entries(user_id,habit_id,logged_on,value) VALUES($1,$2,CURRENT_DATE,$3)
        ON CONFLICT(user_id,habit_id,logged_on) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`,
        [DEMO_USER,id,input.value]);
      if(input.value>=habit.target)await award(client,'habit',id+':'+day,HABIT_XP);
      else await revoke(client,'habit',id+':'+day);
      await client.query('COMMIT');
      return {...habit,value:input.value};
    }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  },
  async archive(id:string){
    const result=await pool.query('UPDATE habits SET archived_at=now() WHERE id=$1 AND user_id=$2 AND archived_at IS NULL',[id,DEMO_USER]);
    return result.rowCount===1;
  }
};
