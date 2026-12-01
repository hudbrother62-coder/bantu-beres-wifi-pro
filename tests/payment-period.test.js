import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentMonths, paymentsInPeriod, paymentPeriodOptions, visiblePayments, readPaymentHistory } from '../src/payment-period.js';

const now = new Date(2026, 11, 1, 0, 5);
const entries = Object.freeze([
  Object.freeze({id:'a',customer_id:'x',paid_at:'2026-12-01',amount:100}),
  Object.freeze({id:'b',customer_id:'x',paid_at:'2026-11-30',amount:250}),
  Object.freeze({id:'c',customer_id:'y',paid_at:'2026-11-01',amount:500}),
  Object.freeze({id:'d',customer_id:'z',paid_at:'2026-10-31',amount:900}),
]);

test('December and November receipts remain separate and original history is unchanged', () => {
  assert.deepEqual(paymentMonths(now), {current:'2026-12',previous:'2026-11'});
  assert.equal(paymentsInPeriod(entries,'current',now).reduce((s,p)=>s+p.amount,0),100);
  assert.equal(paymentsInPeriod(entries,'previous',now).reduce((s,p)=>s+p.amount,0),750);
  assert.deepEqual(paymentsInPeriod(entries,'all',now).map(p=>p.id),['a','b','c','d']);
  assert.equal(entries.length,4);
});
test('January rolls back to December of the previous year', () => {
  assert.deepEqual(paymentMonths(new Date(2027,0,1)),{current:'2027-01',previous:'2026-12'});
});
test('historical month options and empty periods are supported', () => {
  assert.deepEqual(paymentPeriodOptions(entries,now).map(x=>x.value),['current','previous','all','2026-10']);
  assert.deepEqual(paymentsInPeriod(entries,'2026-09',now),[]);
  assert.deepEqual(paymentsInPeriod(entries,'2026-10',now).map(p=>p.id),['d']);
});
test('selection candidates respect period, search and duplicate filters together', () => {
  const customers=[{id:'x',full_name:'Aji'},{id:'y',full_name:'Mawar'}];
  assert.deepEqual(visiblePayments(entries,customers,'previous','aji',true,new Set(['a','b','c']),now).map(p=>p.id),['b']);
  assert.deepEqual(visiblePayments(entries,customers,'previous','',false,new Set(),now).map(p=>p.id),['b','c']);
});
test('history is read across multiple pages without mutation', async () => {
  const ranges=[];
  const result=await readPaymentHistory(async(from,to)=>{ranges.push([from,to]);return {data:entries.slice(from,to+1),error:null};},2);
  assert.deepEqual(ranges,[[0,1],[2,3],[4,5]]);
  assert.deepEqual(result.data,entries);
});
test('history read errors are not silently converted to empty data', async () => {
  const err=new Error('read failed');
  const result=await readPaymentHistory(async()=>({data:null,error:err}),2);
  assert.equal(result.error,err);
});
