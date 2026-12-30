import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from '../../config/database';

export class TeamError extends Error { constructor(public statusCode:number,message:string){super(message);} }
export const teamRouter=Router();
const fail=(status:number,message:string):never=>{throw new TeamError(status,message);};
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('base64url');
const derive=(password:string,salt:string)=>new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,64,{N:16384,r:8,p:1},(err,key)=>err?reject(err):resolve(key)));
const email=z.email().max(254).transform(v=>v.toLowerCase());
const pw=z.string().min(10).max(128);
const uuid=z.uuid();
const page=z.coerce.number().int().min(1).max(10000).default(1);
const cookie='taskflow_team_session';
const cookieOptions={httpOnly:true,sameSite:'strict' as const,secure:process.env.NODE_ENV==='production',path:'/api/teams'};
const sessionToken=(req:Request)=>req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(cookie+'='))?.slice(cookie.length+1)??'';
const account=(res:Response):string=>res.locals.accountId;
const authRate=new Map<string,{count:number;until:number}>();
// Local-development throttle. Replace with distributed rate limiting before exposing publicly.
teamRouter.use((req,res,next)=>{
  res.setHeader('Cache-Control','no-store');
  if(['POST','PATCH','DELETE'].includes(req.method)&&!req.is('application/json'))return next(new TeamError(415,'Use a JSON request body'));
  if(req.path==='/register'||req.path==='/login'){
    const now=Date.now();
    for(const [key,value] of authRate)if(value.until<now)authRate.delete(key);
    const key=req.ip??'local';
    if(authRate.size>=10000&&!authRate.has(key))return next(new TeamError(429,'Too many attempts. Try again later.'));
    const value=authRate.get(key)??{count:0,until:now+10*60*1000};
    if(++value.count>15)return next(new TeamError(429,'Too many attempts. Try again in ten minutes.'));
    authRate.set(key,value);
  }
  next();
});
async function tx<T>(work:(c:PoolClient)=>Promise<T>){
  const c=await pool.connect();
  try{await c.query('BEGIN');const result=await work(c);await c.query('COMMIT');return result;}
  catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
async function session(res:Response,id:string,old:string){
  const value=token();
  await tx(async c=>{
    await c.query('DELETE FROM team_sessions WHERE expires_at<=now() OR token_hash=$1',[hash(old)]);
    await c.query("INSERT INTO team_sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '7 days')",[hash(value),id]);
  });
  res.cookie(cookie,value,{...cookieOptions,maxAge:7*24*60*60*1000});
}
teamRouter.post('/register',async(req,res)=>{
  const b=z.object({name:z.string().trim().min(1).max(100),email,password:pw}).strict().parse(req.body);
  const salt=randomBytes(16).toString('hex'),key=await derive(b.password,salt);
  const {rows:[user]}=await pool.query(`INSERT INTO team_accounts(id,display_name,email,password_hash) VALUES($1,$2,$3,$4)
    ON CONFLICT(email) DO NOTHING RETURNING id,display_name AS name,email`,[randomUUID(),b.name,b.email,salt+':'+key.toString('hex')]);
  if(!user)fail(409,'Could not register with these details. Try signing in.');
  await session(res,user.id,sessionToken(req));res.status(201).json(user);
});
teamRouter.post('/login',async(req,res)=>{
  const b=z.object({email,password:pw}).strict().parse(req.body);
  const {rows:[user]}=await pool.query('SELECT id,display_name AS name,email,password_hash FROM team_accounts WHERE email=$1',[b.email]);
  const [salt,expected]=(user?.password_hash??'00000000000000000000000000000000:'+ '0'.repeat(128)).split(':');
  const key=await derive(b.password,salt);
  if(!user||!timingSafeEqual(key,Buffer.from(expected,'hex')))fail(401,'Email or password is incorrect.');
  await session(res,user.id,sessionToken(req));res.json({id:user.id,name:user.name,email:user.email});
});
teamRouter.use(async(req,res,next)=>{
  const value=sessionToken(req);
  if(!/^[A-Za-z0-9_-]{43}$/.test(value))return next(new TeamError(401,'Sign in to Teams.'));
  const {rows:[s]}=await pool.query('SELECT account_id FROM team_sessions WHERE token_hash=$1 AND expires_at>now()',[hash(value)]);
  if(!s)return next(new TeamError(401,'Your Teams session has expired. Sign in again.'));
  res.locals.accountId=s.account_id;next();
});
teamRouter.get('/me',async(_req,res)=>{
  const {rows:[u]}=await pool.query('SELECT id,display_name AS name,email FROM team_accounts WHERE id=$1',[account(res)]);res.json(u);
});
teamRouter.post('/logout',async(req,res)=>{
  await pool.query('DELETE FROM team_sessions WHERE token_hash=$1',[hash(sessionToken(req))]);res.clearCookie(cookie,cookieOptions);res.status(204).end();
});
type Queryable=Pick<PoolClient,'query'>;
async function member(c:Queryable,team:string,id:string){
  const {rows:[m]}=await c.query('SELECT role FROM team_members WHERE team_id=$1 AND account_id=$2',[team,id]);
  if(!m)fail(404,'Team not found');return m.role as 'owner'|'member';
}
const teamId=(req:Request)=>uuid.parse(req.params.team);
const issueId=(req:Request)=>uuid.parse(req.params.issue);
const issueFields=`id,team_id AS "teamId",title,summary,assignee_id AS "assigneeId",created_by AS "createdBy",status,progress,to_char(due_date,'YYYY-MM-DD') AS "dueDate",created_at AS "createdAt",updated_at AS "updatedAt"`;
async function event(c:Queryable,issue:string,author:string,kind:string,body:string,progress:number|null=null){
  await c.query('INSERT INTO team_updates(id,issue_id,author_id,kind,body,progress) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),issue,author,kind,body,progress]);
}
teamRouter.get('/',async(_req,res)=>{
  const {rows}=await pool.query('SELECT t.id,t.name,m.role FROM teams t JOIN team_members m ON m.team_id=t.id WHERE m.account_id=$1 ORDER BY t.created_at DESC,t.id',[account(res)]);res.json(rows);
});
teamRouter.post('/',async(req,res)=>{
  const name=z.object({name:z.string().trim().min(1).max(100)}).strict().parse(req.body).name,id=randomUUID(),user=account(res);
  await tx(async c=>{await c.query('INSERT INTO teams(id,name,created_by) VALUES($1,$2,$3)',[id,name,user]);await c.query("INSERT INTO team_members(team_id,account_id,role) VALUES($1,$2,'owner')",[id,user]);});
  res.status(201).json({id,name,role:'owner'});
});
teamRouter.post('/join',async(req,res)=>{
  const code=z.object({code:z.string().trim().regex(/^[A-Za-z0-9_-]{43}$/)}).strict().parse(req.body).code,user=account(res);
  const team=await tx(async c=>{
    const {rows:[inv]}=await c.query('SELECT team_id FROM team_invites WHERE code_hash=$1 AND used_at IS NULL AND expires_at>now() FOR UPDATE',[hash(code)]);
    if(!inv)fail(400,'Invite is invalid, expired or already used.');
    await c.query("INSERT INTO team_members(team_id,account_id,role) VALUES($1,$2,'member') ON CONFLICT DO NOTHING",[inv.team_id,user]);
    await c.query('UPDATE team_invites SET used_at=now() WHERE code_hash=$1',[hash(code)]);
    const {rows:[t]}=await c.query('SELECT t.id,t.name,m.role FROM teams t JOIN team_members m ON t.id=m.team_id WHERE t.id=$1 AND m.account_id=$2',[inv.team_id,user]);return t;
  });res.json(team);
});
teamRouter.post('/:team/invites',async(req,res)=>{
  const id=teamId(req);if(await member(pool,id,account(res))!=='owner')fail(403,'Only the team owner may invite members.');
  const code=token();await pool.query("INSERT INTO team_invites(code_hash,team_id,expires_at) VALUES($1,$2,now()+interval '7 days')",[hash(code),id]);
  res.status(201).json({code,expiresInDays:7});
});
teamRouter.get('/:team/members',async(req,res)=>{
  const id=teamId(req);await member(pool,id,account(res));const {rows}=await pool.query('SELECT a.id,a.display_name AS name,m.role FROM team_members m JOIN team_accounts a ON a.id=m.account_id WHERE team_id=$1 ORDER BY m.role DESC,a.display_name,a.id',[id]);res.json(rows);
});
teamRouter.get('/:team/issues',async(req,res)=>{
  const team=teamId(req),p=page.parse(req.query.page),limit=40;await member(pool,team,account(res));
  const result=await tx(async c=>{
    await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {rows:[count]}=await c.query("SELECT count(*)::int AS total,count(*) FILTER(WHERE status='todo')::int AS todo,count(*) FILTER(WHERE status='in_progress')::int AS in_progress,count(*) FILTER(WHERE status='review')::int AS review,count(*) FILTER(WHERE status='done')::int AS done FROM team_issues WHERE team_id=$1",[team]);
    const {rows}=await c.query(`SELECT ${issueFields} FROM team_issues WHERE team_id=$1 ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3`,[team,limit,(p-1)*limit]);
    const {total,...stats}=count;return {issues:rows,stats,pagination:{page:p,total,totalPages:Math.ceil(total/limit)}};
  });res.json(result);
});
teamRouter.post('/:team/issues',async(req,res)=>{
  const team=teamId(req),user=account(res),b=z.object({title:z.string().trim().min(1).max(150),summary:z.string().trim().max(5000).default(''),assigneeId:uuid.nullable().default(null),dueDate:z.iso.date().nullable().default(null)}).strict().parse(req.body);
  const result=await tx(async c=>{
    const role=await member(c,team,user);
    if(b.assigneeId&&b.assigneeId!==user&&role!=='owner')fail(403,'Only the owner may assign work to another member.');
    if(b.assigneeId)await member(c,team,b.assigneeId);
    const {rows:[i]}=await c.query(`INSERT INTO team_issues(id,team_id,title,summary,assignee_id,created_by,due_date) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING ${issueFields}`,[randomUUID(),team,b.title,b.summary,b.assigneeId,user,b.dueDate]);
    await event(c,i.id,user,'created','Created issue');return i;
  });res.status(201).json(result);
});
teamRouter.get('/:team/issues/:issue',async(req,res)=>{
  const team=teamId(req),id=issueId(req),p=page.parse(req.query.page),limit=30;await member(pool,team,account(res));
  const {rows:[issue]}=await pool.query(`SELECT ${issueFields} FROM team_issues WHERE team_id=$1 AND id=$2`,[team,id]);
  if(!issue)fail(404,'Issue not found.');
  const {rows}=await pool.query('SELECT u.id,u.kind,u.body,u.progress,u.created_at AS "createdAt",u.author_id AS "authorId",a.display_name AS author FROM team_updates u JOIN team_accounts a ON a.id=u.author_id WHERE u.issue_id=$1 ORDER BY u.created_at DESC,u.id DESC LIMIT $2 OFFSET $3',[id,limit+1,(p-1)*limit]);
  res.json({issue,updates:rows.slice(0,limit),more:rows.length>limit,page:p});
});
const action=z.discriminatedUnion('action',[
 z.object({action:z.literal('assign'),assigneeId:uuid.nullable()}).strict(),
 z.object({action:z.literal('start')}).strict(),
 z.object({action:z.literal('submit')}).strict(),
 z.object({action:z.literal('approve'),body:z.string().trim().max(2000).default('')}).strict(),
 z.object({action:z.literal('changes'),body:z.string().trim().min(1).max(2000)}).strict(),
 z.object({action:z.literal('reopen'),body:z.string().trim().min(1).max(2000)}).strict(),
 z.object({action:z.literal('progress'),progress:z.number().int().min(0).max(100),body:z.string().trim().min(1).max(2000)}).strict(),
 z.object({action:z.literal('comment'),body:z.string().trim().min(1).max(2000)}).strict()
]);
teamRouter.post('/:team/issues/:issue/actions',async(req,res)=>{
  const team=teamId(req),id=issueId(req),user=account(res),b=action.parse(req.body);
  const result=await tx(async c=>{
    const role=await member(c,team,user);
    const {rows:[i]}=await c.query('SELECT * FROM team_issues WHERE team_id=$1 AND id=$2 FOR UPDATE',[team,id]);if(!i)fail(404,'Issue not found.');
    let status=i.status,progress=i.progress,assignee=i.assignee_id,kind='status',body='',recordProgress:number|null=null;
    const isAssignee=assignee===user;
    switch(b.action){
      case 'assign':
        if(status!=='todo'&&status!=='in_progress')fail(409,'Return issue to active work before reassigning.');
        if(role!=='owner'&&(assignee!==null||b.assigneeId!==user))fail(403,'Only the owner may reassign; members can claim unassigned work.');
        if(b.assigneeId)await member(c,team,b.assigneeId);
        if(status==='in_progress'&&!b.assigneeId)fail(409,'Active work must have an assignee.');
        assignee=b.assigneeId;kind='assignment';
        if(assignee){const {rows:[a]}=await c.query('SELECT display_name FROM team_accounts WHERE id=$1',[assignee]);body='Assigned to '+a.display_name;}else body='Made unassigned';break;
      case 'start':
        if(!isAssignee)fail(403,'Only the assignee may start work.');
        if(status!=='todo')fail(409,'Issue is not ready to start.');status='in_progress';body='Started work';break;
      case 'submit':
        if(!isAssignee)fail(403,'Only the assignee may submit work.');
        if(status!=='in_progress')fail(409,'Start work before requesting review.');
        status='review';body='Submitted for review';break;
      case 'approve':
      case 'changes':
        if(isAssignee)fail(403,'Another team member must review this work.');
        if(status!=='review')fail(409,'Issue is not awaiting review.');
        kind='review';
        if(b.action==='approve'){status='done';progress=100;body='Approved'+(b.body?': '+b.body:'');recordProgress=100;}
        else{status='in_progress';progress=Math.min(progress,99);body='Changes requested: '+b.body;recordProgress=progress;}
        break;
      case 'reopen':
        if(role!=='owner')fail(403,'Only the owner may reopen completed work.');
        if(status!=='done')fail(409,'Only completed issues can be reopened.');
        status=assignee?'in_progress':'todo';progress=Math.min(progress,99);body='Reopened: '+b.body;recordProgress=progress;break;
      case 'progress':
        if(!isAssignee)fail(403,'Only the assignee may update progress.');
        if(status!=='in_progress')fail(409,'Progress updates require active work.');
        progress=b.progress;recordProgress=progress;kind='progress';body=b.body;break;
      case 'comment':kind='comment';body=b.body;break;
    }
    await event(c,id,user,kind,body,recordProgress);
    const {rows:[updated]}=await c.query(`UPDATE team_issues SET status=$3,progress=$4,assignee_id=$5,updated_at=now() WHERE team_id=$1 AND id=$2 RETURNING ${issueFields}`,[team,id,status,progress,assignee]);
    return updated;
  });
  res.json(result);
});
