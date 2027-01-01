import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const window = {};
try { vm.runInNewContext(fs.readFileSync(new URL('../assets/js/finance-period.js', import.meta.url),'utf8'),{window}); } catch(e) { if(e.code!=='ENOENT') throw e; }
const range = (...args) => {
  assert.equal(typeof window.CinarFinancePeriod?.range,'function','Financial period helper is available');
  return window.CinarFinancePeriod.range(...args);
};
test('custom range includes both ends and compares same number of preceding calendar days',()=>{
  const r=range('custom',{start:'2026-12-30',end:'2027-01-01'},'2027-01-10');
  assert.equal(r.days,3); assert.equal(r.previousStart,'2026-12-27'); assert.equal(r.previousEnd,'2026-12-29');
  const rows=[{tx_date:'2026-12-29',amount:9},{tx_date:'2026-12-30',amount:10},{tx_date:'2027-01-01',amount:20},{tx_date:'2027-01-02',amount:99}];
  assert.equal(window.CinarFinancePeriod.filter(rows,r.start,r.end).reduce((a,x)=>a+x.amount,0),30);
});
test('invalid and reversed dates are not silently treated as all-time',()=>{
  for(const dates of [{start:'2026-02-30',end:'2026-03-01'},{start:'2026-02-02',end:'2026-02-01'},{start:'',end:'2027-01-01'}]) assert.throws(()=>range('custom',dates,'2027-01-10'));
});
test('7-day preset and leap-day calculation preserve inclusive date boundaries',()=>{
  const r=range('7d',null,'2027-01-01');assert.equal(r.start,'2026-12-26');assert.equal(r.end,'2027-01-01');assert.equal(r.days,7);
  const leap=range('custom',{start:'2024-02-28',end:'2024-03-01'},'2024-03-10');assert.equal(leap.days,3);assert.equal(leap.previousStart,'2024-02-25');
  assert.equal(range('all',null,'2027-01-01'),null);
});
test('custom chart buckets include older selected months rather than current months',()=>{
  const r=range('custom',{start:'2024-01-10',end:'2024-03-01'},'2027-01-01');
  assert.equal(window.CinarFinancePeriod.months(r.start,r.end).join(','),'2024-01,2024-02,2024-03');
});
