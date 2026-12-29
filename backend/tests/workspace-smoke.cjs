const fs = require('node:fs');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
(async () => {
  const db = new PGlite();
  await db.exec(fs.readFileSync('sql/001_workspace.sql','utf8'));
  const { pool } = require('../dist/config/database.js');
  const query = async (sql, params) => { const result = await db.query(sql, params); return {...result, rowCount:result.affectedRows ?? result.rows.length}; };
  pool.query = query;
  pool.connect = async () => ({query, release(){}});
  const app = require('../dist/app.js').default;
  const server = app.listen(0,'127.0.0.1');
  await new Promise((resolve) => server.once('listening',resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  try {
    const call = async (path, method='GET', body) => {
      const response = await fetch(url + path, {method, headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
      return [response.status, response.status===204?null:await response.json()];
    };
    assert.equal((await call('/api/health'))[0],200);
    assert.equal((await call('/api/tasks','POST',{title:' '}))[0],400);
    const [status,a] = await call('/api/tasks','POST',{title:'Build workspace',summary:'Learn PostgreSQL',priority:'high'});
    assert.equal(status,201);
    const [_,b] = await call('/api/tasks','POST',{title:'Plan week'});
    assert.equal((await call('/api/tasks?limit=1'))[1].pagination.totalPages,2);
    assert.equal((await call('/api/tasks?q=postgresql'))[1].tasks[0].id,a.id);
    assert.equal((await call('/api/tasks?priority=high'))[1].pagination.total,1);
    const [patchStatus,updated] = await call('/api/tasks/'+a.id,'PATCH',{status:'done'});
    assert.equal(patchStatus,200); assert.equal(updated.summary,'Learn PostgreSQL'); assert.equal(updated.priority,'high');
    assert.equal((await call('/api/tasks?scope=done'))[1].stats.done,1);
    assert.equal((await call('/api/tasks/'+a.id,'PATCH',{}))[0],400);
    assert.equal((await call('/api/tasks/'+b.id,'DELETE'))[0],204);
    assert.equal((await call('/api/tasks/'+b.id,'PATCH',{status:'done'}))[0],404);
    console.log('PASS: health, validation, create, search, priority, pagination, patch without resetting other fields, completed scope, delete, missing task.');
  } finally { server.close(); await db.close(); await pool.end(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
