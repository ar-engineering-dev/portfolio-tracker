// Money/time-weighted returns (formulas as in Portfolio Performance,
// reimplemented; no upstream code). Cashflows: {date, amount} where
// deposits are negative from the investor's perspective for XIRR input
// as signed flows; final value is a positive terminal flow.
const day = 864e5, t = d => new Date(d).getTime();
export function xirr(flows) {
  const f = (flows || []).filter(x => x && isFinite(x.amount) && t(x.date)).sort((a,b)=>t(a.date)-t(b.date));
  if (f.length < 2 || !f.some(x=>x.amount<0) || !f.some(x=>x.amount>0)) return null;
  const t0 = t(f[0].date);
  const npv = r => f.reduce((s,x)=>s + x.amount / Math.pow(1+r,(t(x.date)-t0)/(365*day)),0);
  let lo=-0.9999, hi=10;
  if (npv(lo)*npv(hi) > 0) return null;
  for (let i=0;i<100;i++){ const mid=(lo+hi)/2; npv(lo)*npv(mid)<=0 ? hi=mid : lo=mid; }
  return (lo+hi)/2;
}
// TTWROR: chain sub-period returns split at external flows.
// points: [{date,total}], flows: [{date,amount}] deposits positive.
export function ttwror(points, flows = []) {
  const p=(points||[]).filter(x=>x?.total>0).sort((a,b)=>t(a.date)-t(b.date));
  if (p.length<2) return null;
  let acc=1;
  for (let i=1;i<p.length;i++){
    const inflow=flows.filter(f=>t(f.date)>t(p[i-1].date)&&t(f.date)<=t(p[i].date))
      .reduce((s,f)=>s+f.amount,0);
    const base=p[i-1].total+inflow;
    if (base>0) acc*=p[i].total/base;
  }
  return acc-1;
}
