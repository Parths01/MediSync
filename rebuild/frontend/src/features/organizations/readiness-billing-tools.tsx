import React, {useCallback,useEffect,useRef,useState} from "react";
import "./readiness-billing-tools.css";

type Api = <T>(path:string,method?:string,data?:unknown)=>Promise<T>;
type Download = (path:string,format:"pdf"|"csv")=>Promise<void>;
type Checklist = {knowEmergencyNumber:boolean;knowContactPlan:boolean;knowDemoLimits:boolean};
type Readiness = {cardId:string|null;checklist:Checklist;updatedAt:string|null};
const empty:Checklist={knowEmergencyNumber:false,knowContactPlan:false,knowDemoLimits:false};
const checks:{key:keyof Checklist;label:string}[]=[
  {key:"knowEmergencyNumber",label:"I know that 112 is the emergency number in India."},
  {key:"knowContactPlan",label:"I know how to contact a trusted person independently; this demo stores only a fictional contact plan."},
  {key:"knowDemoLimits",label:"I understand this demo cannot contact anyone or dispatch emergency help."},
];
function Feedback({error,success}:{error:string;success:string}) {
 return <>{error && <p className="rb-error" role="alert">{error}</p>}{success && <p className="rb-success" role="status">{success}</p>}</>;
}
export function DemoReadinessTools({api,download}:{api:Api;download:Download}) {
 const [data,setData]=useState<Readiness|null>(null),[draft,setDraft]=useState<Checklist>(empty);
 const [confirmed,setConfirmed]=useState(false),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const sequence=useRef(0);
 const reload=useCallback(async()=>{
   const run=++sequence.current;setLoading(true);setData(null);setError("");setSuccess("");setConfirmed(false);
   try{const next=await api<Readiness>("/demo-readiness");if(run===sequence.current){setData(next);setDraft(next.checklist)}}
   catch{if(run===sequence.current)setError("Unable to load private readiness information.")}
   finally{if(run===sequence.current)setLoading(false)}
 },[api]);
 useEffect(()=>{void reload();return()=>{sequence.current++}},[reload]);
 async function save(create:boolean) {
   if(busy||loading||!data||(create&&!confirmed))return;
   const run=++sequence.current;setBusy(true);setError("");setSuccess("");
   try{const next=await api<Readiness>("/demo-readiness",create?"POST":"PATCH",create?{confirmFictional:true}:draft);
    if(run===sequence.current){setData(next);setDraft(next.checklist);setConfirmed(false);setSuccess(create?"Private training card created.":"Readiness checklist saved.");}}
   catch{if(run===sequence.current)setError("Unable to save readiness information.")}
   finally{if(run===sequence.current)setBusy(false)}
 }
 async function exportCard(){
   setBusy(true);setError("");setSuccess("");
   try{await download("/demo-readiness/card.pdf","pdf");setSuccess("Private training card download started.");}
   catch{setError("Unable to download training card.");}finally{setBusy(false)}
 }
 return <section className="panel rb-panel" aria-labelledby="rb-readiness">
   <div className="rb-heading"><div><span className="kicker">Fictional training only</span><h2 id="rb-readiness">Readiness checklist and training card</h2></div><button className="button outline" disabled={loading||busy} onClick={()=>void reload()}>Refresh readiness</button></div>
   <p>This private exercise is not a medical ID, activation token, emergency contact service or evidence of clinical readiness. It cannot dispatch help. The printable card contains only an opaque training identifier and checklist, no personal or medical information.</p>
   <Feedback error={error} success={success}/>
   {loading?<p role="status">Loading readiness…</p>:!data?<p>No readiness information available.</p>:!data.cardId?<div className="rb-form">
     <label className="rb-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/> I understand this is a fictional training card only.</label>
     <button className="button primary" disabled={!confirmed||busy} onClick={()=>void save(true)}>Create training card</button>
   </div>:<>
     <div className="rb-card"><span className="kicker">Training identifier · not a sharing link</span><strong>{data.cardId}</strong><span>Checklist confirmed: {checks.filter(c=>data.checklist[c.key]).length} of 3</span></div>
     <form className="rb-form" aria-label="Readiness checklist" onSubmit={e=>{e.preventDefault();void save(false)}}>
       {checks.map(({key,label})=><label key={key} className="rb-check"><input type="checkbox" checked={draft[key]} disabled={busy} onChange={e=>setDraft({...draft,[key]:e.target.checked})}/>{label}</label>)}
       <button className="button primary" disabled={busy} type="submit">Save readiness checklist</button>
     </form>
     <p>Downloading is optional; the file has no access credentials or personal details. Save your checklist first so the printed version reflects your saved choices.</p>
     <button className="button outline" disabled={busy} onClick={()=>void exportCard()}>Download training card PDF</button>
   </>}
 </section>
}
type BillingItem={id:number;reference:string;amountPaise:number;currency:"INR";status:string;createdAt:string};
type Billing={items:BillingItem[];summary:{scenarioCount:number;successCount:number;declinedCount:number;simulatedSuccessPaise:number};simulationOnly:true};
const amount=(paise:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(paise/100);
const statusLabel=(s:string)=>s==="SIMULATED_SUCCESS"?"Simulated success":s==="SIMULATED_DECLINED"?"Simulated decline":"Other training outcome";
export function DemoBillingTools({api,download,refreshKey}:{api:Api;download:Download;refreshKey?:number|string}){
 const [data,setData]=useState<Billing|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const seq=useRef(0);
 const reload=useCallback(async()=>{
  const run=++seq.current;setLoading(true);setData(null);setError("");setSuccess("");
  try{const next=await api<Billing>("/demo-billing");if(run===seq.current&&next.simulationOnly===true)setData(next);}
  catch{if(run===seq.current)setError("Unable to load private simulation ledger.")}
  finally{if(run===seq.current)setLoading(false)}
 },[api]);
 useEffect(()=>{void reload();return()=>{seq.current++}},[reload,refreshKey]);
 async function exportReport(path:string,format:"pdf"|"csv"){
  setBusy(true);setError("");setSuccess("");
  try{await download(path,format);setSuccess("Private training export download started.");}
  catch{setError("Unable to download training export.");}finally{setBusy(false)}
 }
 return <section className="panel rb-panel" aria-labelledby="rb-billing">
  <div className="rb-heading"><div><span className="kicker">Local simulation only</span><h2 id="rb-billing">Training outcome ledger</h2></div><button className="button outline" disabled={busy||loading} onClick={()=>void reload()}>Refresh training ledger</button></div>
  <p>Fictional randomized outcomes only. Amounts are illustrative, not money received, debt, settlement, invoices or real payment receipts. No provider or bank is connected. The ledger summarizes up to 100 most recent training outcomes.</p>
  <Feedback error={error} success={success}/>
  {loading?<p role="status">Loading training ledger…</p>:!data?<p>No training ledger available.</p>:<>
   <dl className="rb-stats"><div><dt>Practice scenarios</dt><dd>{data.summary.scenarioCount}</dd></div><div><dt>Simulated success</dt><dd>{data.summary.successCount}</dd></div><div><dt>Simulated decline</dt><dd>{data.summary.declinedCount}</dd></div><div><dt>Illustrative success total</dt><dd>{amount(data.summary.simulatedSuccessPaise)}</dd></div></dl>
   <button className="button outline" disabled={busy} onClick={()=>void exportReport("/demo-billing/report.csv","csv")}>Download training ledger CSV</button>
   {data.items.length===0?<p>No practice scenarios recorded yet.</p>:<div className="rb-scroll" tabIndex={0} role="region" aria-label="Private practice outcomes"><table className="rb-table"><caption>Private training outcomes (not financial records)</caption><thead><tr><th scope="col">Reference</th><th scope="col">Illustrative amount</th><th scope="col">Outcome</th><th scope="col">Recorded (IST)</th><th scope="col">Training export</th></tr></thead><tbody>
   {data.items.map(item=><tr key={item.id}><th scope="row">{item.reference}</th><td>{amount(item.amountPaise)}</td><td>{statusLabel(item.status)}</td><td>{new Date(item.createdAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})}</td><td><button className="button outline" disabled={busy} onClick={()=>void exportReport(`/demo-billing/${item.id}/statement.pdf`,"pdf")} aria-label={`Download training statement PDF for ${item.reference}`}>Statement PDF</button></td></tr>)}
   </tbody></table></div>}
  </>}
 </section>
}
