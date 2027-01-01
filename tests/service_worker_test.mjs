import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

function worker(fail = false) {
  const events = {};
  const deleted = [];
  const written = [];
  let skipped = 0;
  let claimed = 0;
  const cache = {
    addAll: async paths => { if (fail) throw Error('missing asset'); written.push(...paths); },
    put: async req => written.push(req.url),
  };
  const self = {
    location: {origin:'https://ova.test'},
    registration: {scope:'https://ova.test/'},
    clients: {claim:async()=>{claimed++;}},
    addEventListener: (name, handler) => {events[name]=handler;},
    skipWaiting: async()=>{skipped++;},
  };
  vm.runInNewContext(source, {self, URL, caches:{
    open:async()=>cache, keys:async()=>['ova-shell-previous','unrelated'],delete:async key=>{deleted.push(key);return true;},match:async()=>null,
  }, fetch:async()=>({ok:true,type:'basic',clone:()=>({})})});
  const fire = async name => {
    let promise;
    events[name]({waitUntil:p=>{promise=p;}});
    await promise;
  };
  return {events,fire,deleted,written,stats:()=>({skipped,claimed})};
}

test('failed precache prevents activation and leaves the previous shell intact', async () => {
  const w=worker(true);
  await assert.rejects(w.fire('install'),/missing asset/);
  assert.equal(w.stats().skipped,0);
  assert.deepEqual(w.deleted,[]);
});

test('complete precache allows activation and only removes old OVA shells', async () => {
  const w=worker();
  await w.fire('install');
  assert.ok(w.written.includes('./index.html'));
  assert.equal(w.stats().skipped,1);
  await w.fire('activate');
  assert.deepEqual(w.deleted,['ova-shell-previous']);
  assert.equal(w.stats().claimed,1);
});

test('private document, API and foreign URLs are not intercepted or cached', () => {
  const w=worker();
  for (const url of ['https://ova.test/api/index.php?route=files%2Ffarm-1%2Fdocs%2Fsecret.pdf','https://ova.test/uploads/private.pdf','https://other.test/index.html']) {
    let intercepted=false;
    w.events.fetch({request:{method:'GET',url},respondWith:()=>{intercepted=true;}});
    assert.equal(intercepted,false);
  }
  assert.deepEqual(w.written,[]);
});
