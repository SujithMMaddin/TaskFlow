const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
async function test(base){
  const call=async(path,method='GET',body,expected=200)=>{
    const r=await fetch(base+path,{method,headers:body===undefined?{}:{'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const txt=await r.text();assert.equal(r.status,expected,method+' '+path+' '+txt);return txt?JSON.parse(txt):undefined;
  };
  const zone='Asia/Kolkata';
  const localDay=(instant)=>{const o=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(instant)).map(p=>[p.type,p.value]));return o.year+'-'+o.month+'-'+o.day;};
  const task=await call('/api/tasks','POST',{title:'Status history smoke '+randomUUID(),priority:'high',dueDate:'2099-05-01'},201);
  const root='/api/tasks/'+task.id,history=page=>call(root+'/status-history?page='+page);
  try{
    assert.equal((await history(1)).pagination.total,0);
    await call(root,'PATCH',{summary:'Unrelated edit'});
    await call(root,'PATCH',{status:'todo'});
    assert.equal((await history(1)).pagination.total,0);
    const invalid=await call(root,'PATCH',{status:'invalid'},400);assert.ok(invalid.message);
    await call(root,'PATCH',{status:'in_progress'});await call(root,'PATCH',{status:'done'});await call(root,'PATCH',{status:'in_progress'});
    let h=await history(1);
    assert.equal(h.pagination.total,3);assert.deepEqual(h.events.map(e=>[e.fromStatus,e.toStatus]),[['done','in_progress'],['in_progress','done'],['todo','in_progress']]);
    assert.ok(h.events.every(e=>e.taskId===task.id&&Number.isFinite(Date.parse(e.changedAt))));
    const day=localDay(h.events[0].changedAt);
    // In a disposable database the day endpoint has room for all three events.
    const calendar=await call('/api/tasks/calendar?'+new URLSearchParams({from:day,to:day,timeZone:zone}));
    assert.ok(calendar.activity.some(d=>d.day===day&&d.total>=3));
    const dateHistory=await call('/api/tasks/calendar/status-history?'+new URLSearchParams({date:day,timeZone:zone}));
    assert.ok(dateHistory.events.some(e=>e.taskId===task.id&&e.fromStatus==='done'&&e.toStatus==='in_progress'));
    await call(root,'PATCH',{title:'Renamed '+task.title,dueDate:'2099-06-01',priority:'low'});
    h=await history(1);assert.equal(h.pagination.total,3);assert.ok(h.events.every(e=>e.taskTitle.startsWith('Renamed')));
    // Ensure count/page limits even after many transitions on one task.
    for(let i=0;i<20;i++)await call(root,'PATCH',{status:i%2?'in_progress':'todo'});
    h=await history(1);assert.equal(h.pagination.total,23);assert.equal(h.events.length,20);assert.equal(h.pagination.totalPages,2);
    assert.equal((await history(2)).events.length,3);
    await call('/api/tasks/calendar/status-history?date='+day+'&timeZone=Not/AZone','GET',undefined,400);
    await call('/api/tasks/'+randomUUID()+'/status-history','GET',undefined,404);
    console.log('PASS: genuine changes, no duplicate/no-op history, reopen retained, timestamps, calendar independently of due date, pagination, validation and ownership.');
  }finally{
    await call(root,'DELETE',undefined,204);
    await call(root+'/status-history','GET',undefined,404);
  }
}
module.exports=test;
if(require.main===module){
  if(process.env.TASKFLOW_TEST_DATABASE!=='1'){console.error('Use a disposable test database; this creates and deletes a test task and exercises rewards. Set TASKFLOW_TEST_DATABASE=1 to confirm.');process.exit(1);}
  test(process.env.BASE_URL||'http://127.0.0.1:3000').catch(e=>{console.error(e);process.exitCode=1;});
}
