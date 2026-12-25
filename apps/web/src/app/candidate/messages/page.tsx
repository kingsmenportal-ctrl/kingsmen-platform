"use client";
import {useCallback,useEffect,useState} from "react";
type Message={id:string;application_id:string|null;channel:string;direction:string;urgency:string;subject:string|null;body:string;delivery_status:string;evidence_ref:string|null;created_at:string;sent_at:string|null;read_at:string|null};
type Reply={ok?:boolean;error?:string;code?:string;messages?:Message[];policy?:{emailPrimary?:boolean;whatsappUrgentOnly?:boolean;smsBackupOnly?:boolean};message?:Message};
function token():string|null{try{const raw=localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token"),v=raw?JSON.parse(raw):null;return typeof v?.access_token==="string"?v.access_token:null;}catch{return null;}}
function label(v:string){return v.replaceAll("_"," ");}
export default function CandidateMessagesPage(){
 const [messages,setMessages]=useState<Message[]>([]);
 const [loading,setLoading]=useState(true);
 const [busyId,setBusyId]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [identityBlocked,setIdentityBlocked]=useState(false);
 const load=useCallback(async()=>{
  setLoading(true);setError("");setNotice("");setIdentityBlocked(false);
  try{const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,t=token();if(!url||!key)throw new Error("The Kingsmen inbox service is not configured.");if(!t)throw new Error("Sign in to view your portal messages.");const r=await fetch(url.replace(/\/+$/,"")+"/functions/v1/candidate-messages",{headers:{apikey:key,Authorization:"Bearer "+t},cache:"no-store"});const b:Reply=await r.json().catch(()=>({}));if(!r.ok){if(b.code==="IDENTITY_NOT_VERIFIED")setIdentityBlocked(true);throw new Error(b.error||"Portal messages could not be loaded ("+r.status+").");}setMessages(Array.isArray(b.messages)?b.messages:[]);}
  catch(e){setError(e instanceof Error?e.message:"Portal messages could not be loaded.");}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void load();},[load]);
 async function markRead(item:Message){
  setBusyId(item.id);setError("");setNotice("");
  try{const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,t=token();if(!url||!key||!t)throw new Error("Sign in before changing message read status.");const r=await fetch(url.replace(/\/+$/,"")+"/functions/v1/candidate-messages",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+t,"Content-Type":"application/json"},body:JSON.stringify({action:"mark_read",message_id:item.id}),cache:"no-store"});const b:Reply=await r.json().catch(()=>({}));if(!r.ok||!b.ok)throw new Error(b.error||"Message read status was not saved.");setMessages(current=>current.map(m=>m.id===item.id?{...m,read_at:b.message?.read_at||new Date().toISOString(),delivery_status:"READ"}:m));setNotice("Message read status saved.");}
  catch(e){setError(e instanceof Error?e.message:"Message read status was not saved.");}
  finally{setBusyId("");}
 }
 const unread=messages.filter(m=>!m.read_at&&(m.direction==="OUTBOUND"||m.direction==="SYSTEM")).length;
 return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
  <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8"><p className="text-xs font-bold uppercase tracking-widest text-amber-300">Kingsmen · Communication evidence</p><h1 className="mt-2 text-3xl font-black">Message centre</h1><p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">Your portal inbox reads messages recorded in the Kingsmen message ledger. It does not send messages directly to institutions or employers. Email is the primary tracked channel; WhatsApp is urgent-only; SMS is a backup-only channel.</p><div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={()=>void load()} disabled={loading||Boolean(busyId)} className="rounded-xl bg-amber-300 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">{loading?"Loading inbox…":"Refresh inbox"}</button><a href="/candidate/support" className="rounded-xl border border-slate-500 px-5 py-3 text-sm font-semibold text-white">Create support ticket</a><a href="/candidate/outcomes" className="rounded-xl border border-slate-500 px-5 py-3 text-sm font-semibold text-white">Application updates</a></div></header>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}{notice&&!error&&<p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">{notice}</p>}
  {identityBlocked&&<section className="rounded-2xl border border-amber-300 bg-amber-50 p-5"><h2 className="font-bold text-amber-950">Identity verification is required for the private inbox</h2><p className="mt-2 text-sm leading-6 text-amber-950">This account is not linked to a verified candidate record. Submit an identity review request; the inbox will not expose another candidate’s data.</p><a href="/candidate/identity-review" className="mt-3 inline-flex rounded-lg border border-amber-500 px-4 py-2 text-sm font-semibold">Open identity review</a></section>}
  <section className="grid gap-3 sm:grid-cols-3"><article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-600">Messages</p><p className="mt-1 text-3xl font-black">{loading?"—":messages.length}</p></article><article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-600">Unread system/outbound</p><p className="mt-1 text-3xl font-black">{loading?"—":unread}</p></article><article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-600">Primary channel</p><p className="mt-1 text-xl font-black">Email</p><p className="mt-1 text-xs text-slate-500">Delivery evidence is not inferred from message content.</p></article></section>
  {!loading&&messages.length===0&&!error&&!identityBlocked&&<section className="rounded-2xl border border-slate-200 bg-white p-6"><h2 className="font-bold">No messages in the current portal ledger</h2><p className="mt-2 text-sm leading-6 text-slate-600">No message records are available for this verified candidate. That does not indicate a delivery failure or success; it means this inbox query returned no ledger rows.</p><a href="/candidate/support" className="mt-4 inline-flex rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white">Contact Kingsmen support</a></section>}
  <section className="space-y-4">{messages.map(item=><article key={item.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
   <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">{label(item.channel)} · {label(item.direction)} · {label(item.urgency)}</p><h2 className="mt-1 text-lg font-bold">{item.subject||"Kingsmen message"}</h2><p className="mt-1 text-xs text-slate-500">Created {new Date(item.created_at).toLocaleString()}{item.sent_at?" · sent "+new Date(item.sent_at).toLocaleString():""}</p></div><div className="flex flex-wrap gap-2"><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{label(item.delivery_status)}</span>{!item.read_at&&(item.direction==="OUTBOUND"||item.direction==="SYSTEM")&&<span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-950">Unread</span>}</div></div>
   <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{item.body}</p>
   {item.evidence_ref&&<p className="text-xs text-slate-500">Message evidence reference: {item.evidence_ref}</p>}
   {!item.read_at&&(item.direction==="OUTBOUND"||item.direction==="SYSTEM")&&["SENT","DELIVERED","READ"].includes(item.delivery_status)&&<button type="button" onClick={()=>void markRead(item)} disabled={Boolean(busyId)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50">{busyId===item.id?"Saving…":"Mark as read"}</button>}
  </article>)}</section>
  <p className="text-xs leading-5 text-slate-500">Routine updates must use the tracked email-first workflow. This view cannot create provider submissions or guarantee email, SMS or WhatsApp delivery.</p>
 </main>;
}