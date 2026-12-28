// Intrinsic live refresh: on by default, persisted, no daily prompting.
export const AUTO_KEY="portfolio-tracker-auto", INTERVAL_KEY="portfolio-tracker-interval";
export function autoSettings(storage){
  const get=(k)=>{try{return storage?.getItem(k)}catch{return null}};
  const secs=Number(get(INTERVAL_KEY));
  return {enabled:get(AUTO_KEY)!=="0", seconds:[5,10,30,60].includes(secs)?secs:10};
}
export function saveAutoSettings(storage,{enabled,seconds}){
  try{storage?.setItem(AUTO_KEY,enabled?"1":"0");storage?.setItem(INTERVAL_KEY,String(seconds));}catch{}
}
// Faster while a held market trades; slow heartbeat when all closed.
export function refreshDelayMs(activeCount,seconds){
  return (activeCount>0?seconds:Math.max(seconds,60))*1000;
}
export function activeSymbols(positions,statusOf){
  return new Set((positions||[]).filter(p=>["open","extended"].includes(statusOf(p.venue)?.status)).map(p=>p.symbol));
}
// Weak intraday line: totals observed today, scaled into chart geometry.
export function intradayPoints(history,geom,now=new Date()){
  const day=now.toISOString().slice(0,10);
  const pts=(history||[]).filter(h=>new Date(h.at).toISOString().slice(0,10)===day);
  if(pts.length<2||!geom?.coords?.length)return [];
  const vals=pts.map(p=>p.total),min=Math.min(...vals),max=Math.max(...vals),span=(max-min)||1;
  const ys=geom.coords.map(c=>c.y),top=Math.min(...ys),bottom=Math.max(...ys);
  const x0=geom.coords.at(-1).x-90,x1=geom.coords.at(-1).x;
  return pts.map((p,i)=>({x:x0+(x1-x0)*(i/(pts.length-1)),y:bottom-((p.total-min)/span)*(bottom-top)}));
}
export function positionsCsv(rows){
  const esc=v=>`"${String(v??"").replaceAll('"','""')}"`;
  return ["symbol,name,venue,currency,quantity,price,value,cost,totalGain,sessionGain,todayGain",
    ...(rows||[]).map(r=>[r.symbol,r.name,r.venue,r.currency,r.quantity,r.price,r.value,r.cost,r.totalGain,r.sessionGain,r.todayGain].map(esc).join(","))].join("\n");
}
