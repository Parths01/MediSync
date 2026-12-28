import React,{useCallback,useEffect,useRef,useState} from "react";
import "./patient-preference-tools.css";
type Api=<T>(path:string,method?:string,data?:unknown)=>Promise<T>;
type Values={timezone:"Asia/Kolkata"|"UTC";textScale:"standard"|"large";reducedMotion:boolean;highContrast:boolean;address:{city:string;state:string;pin:string}|null;preferredLanguage:"en"|"hi"|"mr"|"gu"};
type Preferences=Values&{cityOptions:{city:string;state:string;pinPrefix:string}[]};
const path="/demo-patient-preferences";
const event="medisync:patient-preferences-changed";
const localeNames={en:"English",hi:"Hindi",mr:"Marathi",gu:"Gujarati"};
function clearAttributes(){const root=document.documentElement;delete root.dataset.medisyncTextScale;delete root.dataset.medisyncReducedMotion;delete root.dataset.medisyncHighContrast}
function applyAttributes(data:Preferences){
 const root=document.documentElement;
 root.dataset.medisyncTextScale=data.textScale;
 root.dataset.medisyncReducedMotion=String(data.reducedMotion);
 root.dataset.medisyncHighContrast=String(data.highContrast);
}
export function PatientAccessibilityController({api,enabled}:{api:Api;enabled:boolean}){
 useEffect(()=>{let active=true,seq=0;clearAttributes();if(!enabled)return;
  const refresh=()=>{const n=++seq;void api<Preferences>(path).then(data=>{if(active&&n===seq)applyAttributes(data)}).catch(()=>{if(active&&n===seq)clearAttributes()})};
  refresh();window.addEventListener(event,refresh);return()=>{active=false;seq++;clearAttributes();window.removeEventListener(event,refresh)};
 },[api,enabled]);return null
}
export function PatientPreferencesTools({api,onChanged}:{api:Api;onChanged?:()=>void|Promise<void>}){
 const [saved,setSaved]=useState<Preferences|null>(null),[draft,setDraft]=useState<Values|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");const seq=useRef(0);
 const load=useCallback(async()=>{const attempt=++seq.current;setLoading(true);setError("");setSaved(null);setDraft(null);try{const data=await api<Preferences>(path);if(attempt===seq.current){setSaved(data);const{cityOptions,...values}=data;setDraft(values)}}catch(e){if(attempt===seq.current)setError(e instanceof Error?e.message:"Unable to load private fictional preferences.")}finally{if(attempt===seq.current)setLoading(false)}},[api]);
 useEffect(()=>{void load();return()=>{seq.current++}},[load]);
 async function save(e:React.FormEvent){e.preventDefault();if(!draft||busy||!saved)return;
  if(draft.address){const match=saved.cityOptions.find(c=>c.city===draft.address?.city&&c.state===draft.address?.state);if(!match||!(/^[1-9][0-9]{5}$/.test(draft.address.pin))||!draft.address.pin.startsWith(match.pinPrefix)){setError("Choose a listed fictional city/state and matching six-digit training PIN format.");return}}
  setBusy(true);setError("");setSuccess("");try{const next=await api<Preferences>(path,"PATCH",draft);setSaved(next);const{cityOptions,...values}=next;setDraft(values);window.dispatchEvent(new Event(event));await onChanged?.();setSuccess("Private fictional preferences saved.")}catch(e){setError(e instanceof Error?e.message:"Unable to save private fictional preferences.")}finally{setBusy(false)}
 }
 const selected=saved?.cityOptions.find(c=>c.city===draft?.address?.city);
 return <section className="panel pp-panel" aria-labelledby="pp-title"><div className="pp-heading"><div><span className="kicker">Own synthetic account preferences</span><h2 id="pp-title">Accessibility, language and regional preferences</h2></div><button className="button outline" disabled={busy||loading} onClick={()=>void load()}>Refresh patient preferences</button></div>
 <p>Accessibility and display preferences apply to this authenticated synthetic patient workspace. Optional location uses a fixed fictional city/state and PIN format only, never street address or actual residence. Display time preferences do not change appointment scheduling, due dates or deadlines in IST.</p>
 {error&&<p role="alert" className="pp-error">{error}</p>}{success&&<p role="status" className="pp-success">{success}</p>}
 {loading?<p role="status">Loading private preferences…</p>:!saved||!draft?<p>No private preference data available.</p>:<>
 <form className="pp-form" aria-label="Edit fictional patient preferences" onSubmit={save}>
 <label>Display timezone<select aria-label="Display timezone" value={draft.timezone} onChange={e=>setDraft({...draft,timezone:e.target.value as Values["timezone"]})} disabled={busy}><option value="Asia/Kolkata">India Standard Time (Asia/Kolkata)</option><option value="UTC">UTC</option></select></label>
 <label>Text size<select aria-label="Text size" value={draft.textScale} onChange={e=>setDraft({...draft,textScale:e.target.value as Values["textScale"]})} disabled={busy}><option value="standard">Standard</option><option value="large">Large</option></select></label>
 <label className="pp-check"><input type="checkbox" checked={draft.reducedMotion} onChange={e=>setDraft({...draft,reducedMotion:e.target.checked})} disabled={busy}/>Reduce decorative motion</label>
 <label className="pp-check"><input type="checkbox" checked={draft.highContrast} onChange={e=>setDraft({...draft,highContrast:e.target.checked})} disabled={busy}/>Higher contrast</label>
 <label>Interface language<select aria-label="Interface language preference" value={draft.preferredLanguage} onChange={e=>setDraft({...draft,preferredLanguage:e.target.value as Values["preferredLanguage"]})} disabled={busy}>{Object.entries(localeNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Fictional city<select aria-label="Fictional city" value={draft.address?.city||""} onChange={e=>{const newCity=saved.cityOptions.find(x=>x.city===e.target.value);setDraft({...draft,address:newCity?{city:newCity.city,state:newCity.state,pin:""}:null})}} disabled={busy}><option value="">Do not record a fictional location</option>{saved.cityOptions.map(c=><option key={c.city} value={c.city}>{c.city}</option>)}</select></label>
 {draft.address&&<><label>Matching fictional state<input value={draft.address.state} readOnly aria-label="Matching fictional state"/></label><label>Training PIN format<input inputMode="numeric" required pattern="[1-9][0-9]{5}" maxLength={6} value={draft.address.pin} onChange={e=>setDraft({...draft,address:{...draft.address!,pin:e.target.value}})} disabled={busy} aria-label="Training PIN format" placeholder={(selected?.pinPrefix||"000")+"000"}/></label><p>Six digits beginning with {selected?.pinPrefix}. This is a fictional format exercise, not address verification.</p></>}
 <button className="button primary" disabled={busy}>Save fictional patient preferences</button></form>
 <div className="pp-display" aria-label="Saved display preview" role="group"><h3>Saved display preview</h3><dl><dt>Selected display timezone</dt><dd>{saved.timezone}</dd><dt>Example current local display time</dt><dd>{new Date().toLocaleString("en-IN",{timeZone:saved.timezone,timeZoneName:"short"})}</dd><dt>Scheduling timezone</dt><dd>Asia/Kolkata (IST, unchanged)</dd><dt>Text size</dt><dd>{saved.textScale==="large"?"Large":"Standard"}</dd><dt>Decorative motion</dt><dd>{saved.reducedMotion?"Reduced":"Standard"}</dd><dt>Contrast</dt><dd>{saved.highContrast?"Higher":"Standard"}</dd><dt>Fictional regional preference</dt><dd>{saved.address?`${saved.address.city}, ${saved.address.state}, ${saved.address.pin}`:"Not configured"}</dd></dl></div>
 </>}
 </section>
}
