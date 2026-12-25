"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
const CATEGORIES=[
 ["ACCOUNT_ACCESS","Account access and sign-in"],["APPLICATION","Application preparation"],["DOCUMENTS","Documents and uploads"],
 ["FINANCE_PAYMENT","Payment or order"],["REFUND","Refund request"],["DEADLINE_RISK","Urgent deadline risk"],
 ["IDENTITY_REVIEW","Identity review"],["SOURCE_UNCERTAINTY","Opportunity/source concern"],["TECHNICAL_BUG","Technical problem"],["OTHER","Other"]
] as const;
type Ticket={id:string;ticket_ref:string;application_id:string|null;category:string;priority:string;status:string;title:string;description:string;created_at:string;updated_at?:string;closed_at?:string|null};
type Reply={ok?:boolean;code?:string;error?:string;message?:string;tickets?:Ticket[];ticket?:Ticket};
function token():string|null{try{const raw=localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token"),v=raw?JSON.parse(raw):null;return typeof v?.access_token==="string"?v.access_token:null;}catch{return null;}}
function label(value:string){return value.replaceAll("_"," ");}
export default function CandidateSupportPage(){
 const [tickets,setTickets]=useState<Ticket[]>([]);
 const [category,setCategory]=useState("OTHER");
 const [title,setTitle]=useState("");
 const [description,setDescription]=useState("");
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [identityBlocked,setIdentityBlocked]=useState(false);
 async function call(method:"GET"|"POST",payload?:Record<string,unknown>){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,t=token();
  if(!url||!key)throw new Error("The Kingsmen support service is not configured for this deployment.");
  if(!t)throw new Error("Sign in to access your private support tickets.");
  const r=await fetch(url.replace(/\/+$/,"")+"/functions/v1/candidate-support",{method,headers:{apikey:key,Authorization:"Bearer "+t,...(method==="POST"?{"Content-Type":"application/json"}:{})},...(method==="POST"?{body:JSON.stringify(payload||{})}:{}),cache:"no-store"});
  const b:Reply=await r.json().catch(()=>({}));
  if(!r.ok){if(b.code==="IDENTITY_NOT_VERIFIED")setIdentityBlocked(true);throw new Error(b.error||"Support service failed ("+r.status+").");}
  return b;
 }
 const load=useCallback(async()=>{setLoading(true);setError("");setIdentityBlocked(false);try{const b=await call("GET");setTickets(Array.isArray(b.tickets)?b.tickets:[]);}catch(e){setError(e instanceof Error?e.message:"Support tickets could not be loaded.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 async function submit(e:FormEvent){e.preventDefault();setSaving(true);setError("");setNotice("");try{const b=await call("POST",{category,title:title.trim(),description:description.trim()});if(!b.ok||!b.ticket)throw new Error(b.error||"Support ticket response was not confirmed.");setTickets(current=>[b.ticket!,...current]);setTitle("");setDescription("");setNotice("Kingsmen recorded ticket "+b.ticket.ticket_ref+". Ticket creation is not a provider decision or a resolution.");}catch(e){setError(e instanceof Error?e.message:"Support ticket could not be recorded.");}finally{setSaving(false);}}
 const openCount=tickets.filter(t=>!["RESOLVED","CLOSED"].includes(t.status)).length;
 return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
  <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8"><p className="text-xs font-bold uppercase tracking-widest text-amber-300">Kingsmen · Candidate support</p><h1 className="mt-2 text-3xl font-black">Support and escalation centre</h1><p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">Create a tracked support ticket in Kingsmen and review your ticket history. The service sets priority for finance and deadline-risk categories. A ticket remains open until an authorised operator updates its status.</p><div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={()=>void load()} disabled={loading||saving} className="rounded-xl bg-amber-300 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">{loading?"Loading ticket history…":"Refresh ticket history"}</button><a href="/candidate/identity-review" className="rounded-xl border border-slate-500 px-5 py-3 text-sm font-semibold text-white">Identity review</a><a href="/candidate/messages" className="rounded-xl border border-slate-500 px-5 py-3 text-sm font-semibold text-white">Message centre</a></div></header>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}{notice&&!error&&<p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">{notice}</p>}
  {identityBlocked&&<section className="rounded-2xl border border-amber-300 bg-amber-50 p-5"><h2 className="font-bold text-amber-950">Verified candidate link required</h2><p className="mt-2 text-sm leading-6 text-amber-950">Private tickets are linked only to a verified candidate identity. Submit a manual identity-review request first. This page cannot bypass the access gate.</p><a href="/candidate/identity-review" className="mt-3 inline-flex rounded-lg border border-amber-500 px-4 py-2 text-sm font-semibold">Start identity review</a></section>}
  <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-bold">Create a support ticket</h2><form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2">
   <label className="grid gap-2 text-sm font-semibold">Category<select value={category} onChange={e=>setCategory(e.target.value)} disabled={saving} className="rounded-xl border border-slate-300 px-3 py-3 font-normal">{CATEGORIES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
   <label className="grid gap-2 text-sm font-semibold">Subject<input value={title} onChange={e=>setTitle(e.target.value)} required minLength={4} maxLength={160} disabled={saving} className="rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="Describe the issue briefly"/></label>
   <label className="grid gap-2 text-sm font-semibold sm:col-span-2">Details<textarea value={description} onChange={e=>setDescription(e.target.value)} required minLength={10} maxLength={4000} rows={5} disabled={saving} className="rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="Explain what happened, what you were trying to do, and any relevant Kingsmen reference. Do not include passwords or one-time codes."/></label>
   <p className="text-xs leading-5 text-slate-500 sm:col-span-2">Priority is assigned by the server. Deadline risk, payment and refund categories receive higher priority. No automated provider contact or payment change is triggered by this ticket.</p>
   <div className="sm:col-span-2"><button disabled={saving||title.trim().length<4||description.trim().length<10||identityBlocked} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{saving?"Recording ticket…":"Create support ticket"}</button></div>
  </form></section>
  <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">Your support history</h2><span className="text-sm text-slate-500">{tickets.length} ticket(s) · {openCount} open</span></div>
   {loading&&<p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Loading support history…</p>}
   {!loading&&tickets.length===0&&!error&&!identityBlocked&&<p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No support tickets are recorded for your verified candidate account.</p>}
   {tickets.map(ticket=><article key={ticket.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{ticket.ticket_ref}</p><h3 className="mt-1 text-lg font-bold">{ticket.title}</h3><p className="mt-1 text-xs text-slate-500">Created {new Date(ticket.created_at).toLocaleString()}</p></div><div className="flex flex-wrap gap-2"><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{label(ticket.status)}</span><span className={"rounded-full px-3 py-1 text-xs font-bold "+(ticket.priority==="URGENT"||ticket.priority==="HIGH"?"bg-amber-100 text-amber-950":"bg-slate-100")}>{label(ticket.priority)} priority</span></div></div>
    <p className="text-xs font-semibold uppercase text-slate-500">{label(ticket.category)}</p><p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{ticket.description}</p>
    {ticket.updated_at&&ticket.updated_at!==ticket.created_at&&<p className="text-xs text-slate-500">Updated {new Date(ticket.updated_at).toLocaleString()}</p>}
   </article>)}
  </section>
  <p className="text-xs leading-5 text-slate-500">Ticket records stay attached to your candidate identity. Do not include passwords, one-time codes or sensitive documents in ticket text. Upload documents through the private Document Vault; operator decisions and outbound communications require their separate authorised workflow.</p>
 </main>;
}