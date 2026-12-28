import React,{useCallback,useEffect,useRef,useState} from "react";
import "./admin-report-tools.css";
import {AdminFinancialGrowthTools, type AdminFinancialGrowthData} from "../organizations/training-invoice-branch-tools";
type Api=<T>(path:string,method?:string,data?:unknown)=>Promise<T>;
type Format="pdf"|"csv"|"xlsx";
type Analytics={from:string;to:string;timezone:"Asia/Kolkata";basis:"createdAt_currentStatus";total:number;open:number;inProgress:number;resolved:number;assigned:number;unassigned:number;escalated:number;byPriority:{priority:string;count:number}[];resolvedWithTimestamp:number;resolvedWithoutTimestamp:number;averageResolutionSeconds:number|null;minResolutionSeconds:number|null;maxResolutionSeconds:number|null};
type Report=AdminFinancialGrowthData & {from:string;to:string;timezone:"Asia/Kolkata";basis:"createdAt_currentStatus";domains:{domain:string;total:number;breakdown:{status:string;count:number}[]}[];support:Analytics};
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const days=(date:string)=>Date.parse(date+"T00:00:00Z")/86400000;
const human=(s:string)=>s.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/_/g," ").toLowerCase().replace(/^./,c=>c.toUpperCase());
const duration=(n:number|null)=>n===null?"Not available":n<60?`${Math.round(n)} sec`:n<3600?`${Math.round(n/60)} min`:`${(n/3600).toFixed(1)} hr`;
function AnalyticsView({data}:{data:Analytics}){
 const counts=[["Total inquiries",data.total],["Open",data.open],["In progress",data.inProgress],["Resolved",data.resolved],["Assigned",data.assigned],["Unassigned",data.unassigned],["Escalated",data.escalated]];
 return <>
  <dl className="ar-grid">{counts.map(([label,count])=><div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
  <h3>Current priority</h3><dl className="ar-grid">{data.byPriority.map(p=><div key={p.priority}><dt>{human(p.priority)}</dt><dd>{p.count}</dd></div>)}</dl>
  <h3>Recorded resolution times</h3><p>Based only on resolved inquiries with a recorded resolution timestamp. This is not an SLA or time-series metric.</p>
  <dl className="ar-grid">{[["Average",duration(data.averageResolutionSeconds)],["Minimum",duration(data.minResolutionSeconds)],["Maximum",duration(data.maxResolutionSeconds)],["With timestamp",data.resolvedWithTimestamp],["Without timestamp",data.resolvedWithoutTimestamp]].map(([name,val])=><div key={name}><dt>{name}</dt><dd>{val}</dd></div>)}</dl>
 </>;
}
function useRange<T>(api:Api,path:string,refreshKey?:string|number){
 const initial=today();const [from,setFrom]=useState(initial),[to,setTo]=useState(initial),[range,setRange]=useState({from:initial,to:initial});
 const [data,setData]=useState<T|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[version,setVersion]=useState(0);
 const seq=useRef(0);const reload=useCallback(async()=>{
  const attempt=++seq.current;setLoading(true);setData(null);setError("");
  try{const next=await api<T>(path+"?"+new URLSearchParams(range));if(attempt===seq.current)setData(next);}
  catch{if(attempt===seq.current)setError("Unable to load this private aggregate report.");}
  finally{if(attempt===seq.current)setLoading(false)}
 },[api,path,range]);
 useEffect(()=>{void reload();return()=>{seq.current++}},[reload,version,refreshKey]);
 function apply(e:React.FormEvent){
  e.preventDefault();const span=days(to)-days(from)+1;
  if(!Number.isFinite(span)||span<1||span>31){setError("Choose a valid inclusive date range of 1 to 31 days.");return;}
  setRange({from,to});setVersion(v=>v+1);
 }
 return{from,to,setFrom,setTo,range,data,error,loading,apply};
}
function RangeForm({fields}:{fields:Pick<ReturnType<typeof useRange>,"from"|"to"|"setFrom"|"setTo"|"loading"|"apply">}){
 return <form className="ar-filter" aria-label="Report date range" onSubmit={fields.apply}><label>From (IST)<input type="date" required value={fields.from} onChange={e=>fields.setFrom(e.target.value)}/></label><label>To (IST)<input type="date" required value={fields.to} onChange={e=>fields.setTo(e.target.value)}/></label><button className="button primary" disabled={fields.loading}>Apply date range</button></form>
}
export function SupportAnalyticsTools({api,refreshKey}:{api:Api;refreshKey?:string|number}){
 const f=useRange<Analytics>(api,"/support-workflow/analytics",refreshKey);
 return <section className="panel ar-panel" aria-labelledby="ar-support"><div><span className="kicker">Synthetic operations</span><h2 id="ar-support">Support queue analytics</h2></div><p>Aggregate only; limited to current consent and assignment scope. Counts describe current status for inquiries created in the selected inclusive IST range, not historical snapshots or clinical operations.</p><RangeForm fields={f}/>{f.error&&<p className="ar-error" role="alert">{f.error}</p>}{f.loading?<p role="status">Loading analytics…</p>:f.data?<><p>Showing {f.data.from} to {f.data.to} (IST).</p><AnalyticsView data={f.data}/></>:<p>No analytics available.</p>}</section>
}
export function AdminReportTools({api,download}:{api:Api;download:(path:string,format:Format)=>Promise<void>}){
 const f=useRange<Report>(api,"/admin/reports");const [busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 async function exportFile(format:Format){
  setBusy(true);setError("");setSuccess("");try{await download("/admin/reports/download?"+new URLSearchParams({...f.range,format}),format);setSuccess("Private aggregate export download started.");}catch{setError("Unable to download private aggregate report.");}finally{setBusy(false)}
 }
 return <section className="panel ar-panel" aria-labelledby="ar-admin"><div><span className="kicker">Synthetic operations only</span><h2 id="ar-admin">Administrative reports</h2></div><p>Redacted aggregate counts only. Current statuses for demo records created during the selected inclusive IST dates; not historical trends, clinical performance, legal statements or billing records.</p><RangeForm fields={f}/>{f.error&&<p className="ar-error" role="alert">{f.error}</p>}{error&&<p className="ar-error" role="alert">{error}</p>}{success&&<p className="ar-success" role="status">{success}</p>}
 {f.loading?<p role="status">Loading aggregate reports…</p>:!f.data?<p>No aggregate report available.</p>:<><p>Showing {f.data.from} to {f.data.to} (IST).</p><div className="ar-actions">{(["csv","pdf","xlsx"] as const).map(format=><button key={format} disabled={busy} className="button outline" onClick={()=>void exportFile(format)}>Download report {format.toUpperCase()}</button>)}</div>
 <div className="ar-domain-grid">{f.data.domains.map(d=><article key={d.domain} className="ar-domain"><h3>{human(d.domain)}</h3><strong>Total: {d.total}</strong>{d.breakdown.length===0?<p>No status breakdown.</p>:<dl>{d.breakdown.map(s=><div key={s.status}><dt>{human(s.status)}</dt><dd>{s.count}</dd></div>)}</dl>}</article>)}</div>
 <h3>Shared support operations</h3><AnalyticsView data={f.data.support}/><AdminFinancialGrowthTools data={f.data}/></>}
 </section>
}
