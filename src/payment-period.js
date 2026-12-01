const monthKey = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
const dateMonth = payment => String(payment.paid_at || '').slice(0,7);
const validMonth = month => /^\d{4}-(0[1-9]|1[0-2])$/.test(month);

export function paymentMonths(now = new Date()) {
  return {current:monthKey(now),previous:monthKey(new Date(now.getFullYear(),now.getMonth()-1,1))};
}
export function paymentsInPeriod(payments, period, now = new Date()) {
  const months=paymentMonths(now);
  if(period==='all') return [...payments];
  const month=period==='current'?months.current:period==='previous'?months.previous:period;
  return payments.filter(p=>dateMonth(p)===month);
}
export function paymentPeriodOptions(payments, now = new Date()) {
  const {current,previous}=paymentMonths(now);
  const older=[...new Set(payments.map(dateMonth))].filter(m=>validMonth(m)&&m!==current&&m!==previous).sort().reverse();
  return [{value:'current',month:current},{value:'previous',month:previous},{value:'all',month:null},...older.map(month=>({value:month,month}))];
}
export function visiblePayments(payments, customers, period, search, duplicatesOnly, duplicates, now = new Date()) {
  const q=String(search||'').trim().toLocaleLowerCase('id');
  const customerById=new Map(customers.map(c=>[c.id,c]));
  return paymentsInPeriod(payments,period,now).filter(p=>{
    const c=customerById.get(p.customer_id);
    return [c?.full_name,c?.phone,p.method,p.note,p.amount,String(p.paid_at).slice(0,10)].join(' ').toLocaleLowerCase('id').includes(q)
      && (!duplicatesOnly||duplicates.has(p.id));
  }).sort((a,b)=>String(b.paid_at).localeCompare(String(a.paid_at)));
}
export async function readPaymentHistory(fetchPage, pageSize=500) {
  const data=[];
  for(let from=0;;from+=pageSize) {
    const result=await fetchPage(from,from+pageSize-1);
    if(result.error)return {data:null,error:result.error};
    const page=result.data||[];
    data.push(...page);
    if(page.length<pageSize)return {data,error:null};
  }
}
