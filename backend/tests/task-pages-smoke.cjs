// Run against the LOCAL TaskFlow dev API: node tests/task-pages-smoke.cjs
// Creates two temporary tasks and cleans them up in finally. Do not run on production.
const assert = require('node:assert/strict');
const base = process.env.TASKFLOW_TEST_URL || 'http://127.0.0.1:3000';
const json = async (path, method='GET', body) => {
  const response = await fetch(base+path, {method, ...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  assert.ok(response.ok, await response.clone().text());
  return response.status===204?null:response.json();
};
(async()=>{
  const ids=[];
  try {
    const a=await json('/api/tasks','POST',{title:'[Smoke test] journal',status:'done'});
    ids.push(a.id); assert.equal(a.status,'todo');
    const b=await json('/api/tasks','POST',{title:'[Smoke test] isolation'});
    ids.push(b.id);
    await json('/api/tasks/'+a.id+'/notes','POST',{body:'Temporary progress update',progress:35});
    const upload=await fetch(base+'/api/tasks/'+a.id+'/files?filename=smoke.txt',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:Buffer.from('TaskFlow smoke test')});
    assert.equal(upload.status,201,await upload.clone().text());
    const file=await upload.json();
    const page=await json('/api/tasks/'+a.id+'/page');
    assert.equal(page.progress,35);assert.equal(page.notes.length,1);assert.equal(page.files.length,1);
    const isolated=await json('/api/tasks/'+b.id+'/page');
    assert.equal(isolated.notes.length,0);assert.equal(isolated.files.length,0);
    const download=await fetch(base+'/api/tasks/'+a.id+'/files/'+file.id);
    assert.equal(await download.text(),'TaskFlow smoke test');
    assert.match(download.headers.get('content-disposition'),/attachment/);
    assert.equal((await fetch(base+'/api/tasks/'+b.id+'/files/'+file.id)).status,404);
    await json('/api/tasks/'+a.id+'/files/'+file.id,'DELETE');
    assert.equal((await json('/api/tasks/'+a.id+'/page')).files.length,0);
    console.log('PASS: creation rule, note, progress, binary attachment, download, isolation and deletion.');
  } finally {
    for(const id of ids)try{await json('/api/tasks/'+id,'DELETE');}catch(e){console.error('Cleanup failed for task',id,e);}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
