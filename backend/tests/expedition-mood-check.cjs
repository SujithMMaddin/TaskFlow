// Read-only smoke test; use after migration 004 and the new backend source.
const assert=require('node:assert/strict');
(async()=>{
 const r=await fetch('http://127.0.0.1:3000/api/expedition/today');
 assert.equal(r.status,200); const d=await r.json();
 assert.ok(Number.isInteger(d.overdue)&&d.overdue>=0);
 assert.ok(d.overdue<=d.open);
 assert.equal(d.open,d.active+d.queued);
 assert.equal(d.week.at(-1).xp,d.todayXp);
 console.log('PASS: full overdue count and expedition totals are consistent.');
})().catch(e=>{console.error(e);process.exitCode=1;});
