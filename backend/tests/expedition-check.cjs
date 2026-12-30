// Read-only smoke check for a running local backend. No data changes.
const assert = require('node:assert/strict');
(async () => {
  const response = await fetch('http://127.0.0.1:3000/api/expedition/today');
  assert.equal(response.status, 200, 'Apply migration and run the backend first.');
  const data = await response.json();
  assert.match(data.day, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Array.isArray(data.tasks) && Array.isArray(data.habits));
  assert.equal(data.week.length, 7);
  for (const key of ['xp', 'todayXp', 'open', 'tasksCompletedToday']) {
    assert.ok(Number.isInteger(data[key]) && data[key] >= 0, key);
  }
  console.log('PASS: expedition dashboard available; no data changed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
