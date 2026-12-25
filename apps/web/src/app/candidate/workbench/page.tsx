"use client";
import {useCallback,useEffect,useState} from "react";

const TASKS=[
 {id:"profile",title:"Reusable profile",description:"Keep your candidate details current and save them to your verified Kingsmen profile."},
 {id:"id",title:"Identity and consent",description:"Complete the authorised identity-review process and current profile-processing consent."},
 {id:"results",title:"Results and documents",description:"Organise results, certificates and application evidence in the private Document Vault."},
 {id:"route",title:"Opportunity and route",description:"Choose a priority route and review current, evidence-backed opportunities."}
] as const;
const PATHWAYS=[
 ["higher-education","Higher Education"],["tvet","TVET"],["seta","SETA programmes & learnerships"],
 ["internships","Internships"],["apprenticeships","Apprenticeships"],["employment","Employment"]
] as const;
type Readiness={ready?:boolean;error?:string;code?:string;completed_tasks?:string[];priority_pathway?:string;revision?:number;updated_at?:string|null;message?:string};
function token():string|null{try{const raw=localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token"),v=raw?JSON.parse(raw):null;return typeof v?.access_token==="string"?v.access_token:null;}catch{return null;}}
export default function CandidateWorkbenchPage(){
 const [completed,setCompleted]=useState<string[]>([]);
 const [priority,setPriority]=useState("");
 const [revision,setRevision]=useState(0);
 const [updatedAt,setUpdatedAt]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [identityBlocked,setIdentityBlocked]=useState(false);
 const call=useCallback(async(action:"load"|"save")=>{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,t=token();
  if(!url||!key)throw new Error("The Kingsmen workspace readiness service is not configured.");
  if(!t)throw new Error("Sign in to load or save workspace readiness.");
  const r=await fetch(url.replace(/\/+$/,"")+"/functions/v1/candidate-workspace-readiness",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+t,"Content-Type":"application/json"},body:JSON.stringify(action==="load"?{action}:{action,completed_tasks:completed,priority_pathway:priority}) ,cache:"no-store"});
  const b:Readiness=await r.json().catch(()=>({}));
  if(!r.ok||b.ready!==true)throw Object.assign(new Error(b.error||"Workspace readiness request failed ("+r.status+")."),{code:b.code||""});
  return b;
 },[completed,priority]);
 const load=useCallback(async()=>{
  setLoading(true);setError("");setNotice("");setIdentityBlocked(false);
  try{const b=await call("load");setCompleted(Array.isArray(b.completed_tasks)?b.completed_tasks:[]);setPriority(b.priority_pathway||"");setRevision(typeof b.revision==="number"?b.revision:0);setUpdatedAt(b.updated_at||null);}
  catch(e){const code=(e as {code?:string}).code||"";setIdentityBlocked(code==="IDENTITY_NOT_VERIFIED");setError(e instanceof Error?e.message:"Readiness could not be loaded.");}
  finally{setLoading(false);}
 },[call]);
 useEffect(()=>{void load();},[]);
 async function save(){
  setSaving(true);setError("");setNotice("");
  try{const b=await call("save");setCompleted(Array.isArray(b.completed_tasks)?b.completed_tasks:completed);setPriority(b.priority_pathway||priority);setRevision(typeof b.revision==="number"?b.revision:revision);setUpdatedAt(b.updated_at||null);setNotice(b.message||"Readiness progress saved to your verified Kingsmen workspace.");}
  catch(e){const code=(e as {code?:string}).code||"";if(code==="IDENTITY_NOT_VERIFIED")setIdentityBlocked(true);setError(e instanceof Error?e.message:"Readiness progress could not be saved.");}
  finally{setSaving(false);}
 }
 function toggle(id:string,checked:boolean){setCompleted(current=>checked?[...new Set([...current,id])]:current.filter(x=>x!==id));}
 const percent=Math.round(completed.length/TASKS.length*100);
 return <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
  <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8"><p className="text-xs font-bold uppercase tracking-widest text-amber-300">Kingsmen · Readiness and route management</p><h1 className="mt-2 text-3xl font-black">Application workbench</h1><p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">Track your preparation checklist and priority pathway. This is personal readiness progress, not identity approval, an eligibility decision, provider submission, or an outcome.</p><div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={()=>void load()} disabled={loading||saving} className="rounded-xl bg-amber-300 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">{loading?"Loading readiness…":"Reload saved readiness"}</button><button type="button" onClick={()=>void save()} disabled={loading||saving} className="rounded-xl border border-slate-500 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving?"Saving…":"Save readiness"}</button></div></header>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
  {notice&&!error&&<p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">{notice}</p>}
  {identityBlocked&&<section className="rounded-2xl border border-amber-300 bg-amber-50 p-5"><h2 className="font-bold text-amber-950">Authorised identity verification required</h2><p className="mt-2 text-sm leading-6 text-amber-950">The readiness service has not opened this workspace because an authorised reviewer has not verified the identity link. This page cannot bypass that gate.</p><a href="/candidate/profile" className="mt-3 inline-flex rounded-lg border border-amber-500 px-4 py-2 text-sm font-semibold">Review profile and consent</a><a href="/candidate/support" className="ml-3 mt-3 inline-flex rounded-lg border border-amber-500 px-4 py-2 text-sm font-semibold">Request help</a></section>}
  <section className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-bold">Preparation checklist</h2><p className="mt-1 text-sm text-slate-600">Saved progress stays separate from verified identity and provider status.</p></div><div className="min-w-32"><div className="flex justify-between text-xs text-slate-500"><span>Checklist</span><span>{completed.length}/{TASKS.length}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-400" style={{width:percent+"%"}}/></div></div></div>
   <div className="mt-4 space-y-3">{TASKS.map(task=><label key={task.id} className="flex cursor-pointer gap-3 rounded-xl border border-slate-200 p-4"><input type="checkbox" checked={completed.includes(task.id)} disabled={loading||saving||identityBlocked} onChange={e=>toggle(task.id,e.target.checked)} className="mt-1 h-4 w-4"/><span><span className="block font-semibold">{task.title}</span><span className="mt-1 block text-sm leading-5 text-slate-600">{task.description}</span></span></label>)}</div>
  </section>
  <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-bold">All six pathways remain available</h2><p className="mt-1 text-sm text-slate-600">Choose a priority for your readiness view; this does not limit discovery of other routes.</p><label className="mt-4 grid max-w-2xl gap-2 text-sm font-semibold">Priority pathway<select value={priority} onChange={e=>setPriority(e.target.value)} disabled={loading||saving||identityBlocked} className="rounded-xl border border-slate-300 bg-white px-3 py-3 font-normal"><option value="">Choose a priority (optional)</option>{PATHWAYS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   <div className="mt-4 flex flex-wrap gap-3"><a href="/candidate/institutions" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Institution Finder</a><a href="/candidate/opportunity-matches" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Verified opportunity matches</a><a href="/candidate/applications" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Applications</a><a href="/candidate/documents" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Document Vault</a><a href="/candidate/outcomes" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Status and outcome evidence</a></div>
  </section>
  {revision>0&&<p className="text-xs text-slate-500">Saved revision {revision}{updatedAt?" · updated "+new Date(updatedAt).toLocaleString():""}.</p>}
  <p className="text-xs leading-5 text-slate-500">Readiness is user-managed preparation data. Kingsmen will not infer open opportunities, eligibility, paid status, provider receipt, or outcomes from checklist selections. CAO remains one parent application with programme choices as child records.</p>
 </main>;
}