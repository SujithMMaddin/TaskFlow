// Read-only local check: no task, reward or habit records are changed.
const assert = require('node:assert/strict');
(async()=>{
 const res=await fetch('http://127.0.0.1:3000/api/expedition/today');
 assert.equal(res.status,200,'Start backend with migration 004 applied');
 const d=await res.json();
 assert.match(d.day,/^\d{4}-\d{2}-\d{2}$/);
 for(const key of ['open','active','queued','future','unscheduled','xp','todayXp','tasksCompletedToday'])
   assert.ok(Number.isInteger(d[key])&&d[key]>=0,key);
 assert.equal(d.open,d.active+d.queued,'Queue counts agree');
 assert.ok(d.tasks.length<=8 && d.tasks.length<=d.open);
 if(d.active) assert.equal(d.tasks[0].status,'in_progress');
 assert.ok(d.tasks.every(t=>t.status!=='done'));
 assert.equal(d.week.length,7);assert.equal(d.week.at(-1).day,d.day);
 assert.equal(d.week.at(-1).xp,d.todayXp);assert.ok(d.xp>=d.todayXp);
 console.log('PASS: live agenda counts, featured task, active XP and seven-day totals agree. No data changed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
