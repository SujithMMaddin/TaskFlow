const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
async function smoke(base){
 const secret=randomUUID().slice(0,12),sid={a:'',b:'',c:''};
 async function request(path,{method='GET',body,who,status=200}={}){
  const r=await fetch(base+path,{method,headers:{...(body!==undefined?{'content-type':'application/json'}:{}),...(who&&sid[who]?{cookie:sid[who]}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  const response=await r.text();assert.equal(r.status,status,method+' '+path+' '+response);
  const cookie=r.headers.get('set-cookie');if(who&&cookie)sid[who]=cookie.split(';')[0];
  return response?JSON.parse(response):undefined;
 }
 const post=(path,body,who,status=200)=>request(path,{method:'POST',body,who,status});
 const get=(path,who,status=200)=>request(path,{who,status});
 const tasks=[];
 try{
  const day='2098-05-13';
  for(let i=0;i<3;i++)tasks.push(await post('/api/tasks',{title:'Calendar smoke '+secret+' '+i,dueDate:day,priority:'medium'},undefined,201));
  const view=await get('/api/tasks/calendar?from=2098-05-01&to=2098-05-31');
  const cell=view.days.find(d=>d.day===day);assert.ok(cell.total>=3);assert.equal(cell.previews.length,2);
  const detail=await get('/api/tasks/calendar/day?date='+day);assert.ok(tasks.every(t=>detail.tasks.some(i=>i.id===t.id)));
  await request('/api/tasks/'+tasks[0].id,{method:'PATCH',body:{dueDate:'2098-06-01',status:'in_progress'}});
  const newDay=await get('/api/tasks/calendar/day?date=2098-06-01');assert.ok(newDay.tasks.some(i=>i.id===tasks[0].id && i.status==='in_progress'));
  await get('/api/tasks/calendar?from=2098-01-01&to=2098-05-31',undefined,400);
  console.log('PASS calendar bounded range, day counts, 2 previews, status and rescheduling');
 }finally{for(const t of tasks)await request('/api/tasks/'+t.id,{method:'DELETE',status:204});}
 await get('/api/teams/me',undefined,401);
 const users={},passwords={};
 for(const who of ['a','b','c']){passwords[who]='Testing-'+randomUUID();users[who]=await post('/api/teams/register',{name:'Smoke '+who,email:secret+who+'@example.test',password:passwords[who]},who,201);}
 const team=await post('/api/teams',{name:'Smoke '+secret},'a',201),root='/api/teams/'+team.id;
 await get(root+'/members','c',404);
 const invite=await post(root+'/invites',{},'a',201);
 await post('/api/teams/join',{code:invite.code},'b');
 await post('/api/teams/join',{code:invite.code},'c',400);
 await post(root+'/invites',{},'b',403);
 const issue=await post(root+'/issues',{title:'Review smoke',summary:'Shared issue',assigneeId:users.b.id},'a',201);
 const ir=root+'/issues/'+issue.id,a=ir+'/actions';
 await get(ir,'c',404);
 await post(a,{action:'start'},'a',403);
 await post(a,{action:'start'},'b');
 await post(a,{action:'progress',progress:70,body:'Tests written'},'b');
 await post(a,{action:'submit'},'b');
 await post(a,{action:'approve',body:'Self review'},'b',403);
 await post(a,{action:'changes',body:'Add an edge case'},'a');
 assert.equal((await get(ir,'b')).issue.status,'in_progress');
 await post(a,{action:'progress',progress:95,body:'Edge case handled'},'b');
 await post(a,{action:'submit'},'b');
 const approved=await post(a,{action:'approve',body:'Looks good'},'a');assert.equal(approved.status,'done');assert.equal(approved.progress,100);
 await post(a,{action:'reopen',body:'New requirement'},'b',403);
 await post(a,{action:'reopen',body:'New requirement'},'a');
 const d=await get(ir,'b');assert.equal(d.issue.status,'in_progress');assert.ok(d.updates.some(u=>u.kind==='review'&&u.authorId===users.a.id));
 const list=await get(root+'/issues','b');assert.ok(list.issues.some(i=>i.id===issue.id));assert.equal(list.stats.in_progress,1);
 await post('/api/teams/logout',{},'b',204);await get(root+'/members','b',401);
 await post('/api/teams/login',{email:secret+'b@example.test',password:'Incorrect password'},'b',401);
 const login=await post('/api/teams/login',{email:secret+'b@example.test',password:passwords.b},'b');assert.equal(login.id,users.b.id);await get(root+'/members','b');
 console.log('PASS authenticated team membership, one-use invitations, non-member isolation, assignment, progress, independent review, reopen, audit entries, logout');
}
module.exports=smoke;
if(require.main===module){
 if(process.env.TASKFLOW_TEST_DATABASE!=='1'){console.error('Run ONLY against a disposable test database: this creates three new team accounts and a team. Set TASKFLOW_TEST_DATABASE=1 to confirm.');process.exit(1);}
 smoke(process.env.BASE_URL||'http://127.0.0.1:3000').catch(e=>{console.error(e);process.exitCode=1;});
}
