"use client";
import {useCallback,useEffect,useState,type ChangeEvent,type FormEvent} from "react";

const MAX_BYTES=8*1024*1024;
const TYPES=["application/pdf","image/jpeg","image/png"];
type Evidence={id:string;original_filename:string;mime_type:string;size_bytes:number;review_status:string;reviewer_note?:string|null;uploaded_at?:string|null;reviewed_at?:string|null};
type RequestItem={id:string;candidate_reference?:string|null;request_status:string;claimant_message?:string|null;candidate_response?:string|null;reviewer_note?:string|null;created_at:string;updated_at?:string|null;reviewed_at?:string|null;evidence:Evidence[]};
type Reply={error?:string;message?:string;request_id?:string;status?:string;requests?:RequestItem[]};
function token():string|null{try{const raw=localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token"),v=raw?JSON.parse(raw):null;return typeof v?.access_token==="string"?v.access_token:null;}catch{return null;}}
function stateLabel(value:string){return value.replaceAll("_"," ").toLowerCase().replace(/^\w/,c=>c.toUpperCase());}
export default function CandidateIdentityReviewPage(){
 const [requests,setRequests]=useState<RequestItem[]>([]);
 const [candidateReference,setCandidateReference]=useState("");
 const [claimantName,setClaimantName]=useState("");
 const [claimantMessage,setClaimantMessage]=useState("");
 const [followup,setFollowup]=useState<Record<string,string>>({});
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [fileRequest,setFileRequest]=useState<string|null>(null);
 async function call(path:string,method:"GET"|"POST",payload?:Record<string,unknown>){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,t=token();
  if(!url||!key)throw new Error("Kingsmen identity-review services are not configured for this deployment.");
  if(!t)throw new Error("Sign in before requesting or reviewing your own identity status.");
  const response=await fetch(url.replace(/\/+$/,"")+"/functions/v1/"+path,{method,headers:{apikey:key,Authorization:"Bearer "+t,...(method==="POST"?{"Content-Type":"application/json"}:{})},...(method==="POST"?{body:JSON.stringify(payload||{})}:{}),cache:"no-store"});
  const body:Reply=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(body.error||"Identity-review request failed ("+response.status+").");
  return body;
 }
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{const body=await call("candidate-identity-review-status","GET");const rows=Array.isArray(body.requests)?body.requests:[];setRequests(rows);if(rows.length)setCandidateReference(v=>v||rows[0].candidate_reference||"");}
  catch(e){setError(e instanceof Error?e.message:"Identity-review status could not be loaded.");}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void load();},[load]);
 async function createRequest(e:FormEvent){
  e.preventDefault();setBusy("create");setError("");setNotice("");
  try{
   const body=await call("candidate-identity-review-request","POST",{candidate_reference:candidateReference.trim(),claimant_name:claimantName.trim(),claimant_message:claimantMessage.trim()});
   setNotice(body.message||"Identity-review request was recorded for manual review.");
   setClaimantMessage("");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"Identity-review request was not recorded.");}
  finally{setBusy("");}
 }
 async function uploadEvidence(requestId:string,event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];event.target.value="";if(!file)return;
  setBusy("upload:"+requestId);setError("");setNotice("");
  try{
   if(file.size<1||file.size>MAX_BYTES)throw new Error("Choose a non-empty PDF, JPEG or PNG file no larger than 8 MiB.");
   if(!TYPES.includes(file.type))throw new Error("Only PDF, JPEG and PNG evidence files are accepted.");
   const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,t=token();
   if(!url||!key||!t)throw new Error("Sign in before uploading evidence.");
   const form=new FormData();form.append("request_id",requestId);form.append("file",file,file.name);
   const response=await fetch(url.replace(/\/+$/,"")+"/functions/v1/candidate-identity-review-evidence-upload",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+t},body:form,cache:"no-store"});
   const body:Reply=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(body.error||"Evidence upload failed ("+response.status+").");
   setNotice(body.message||"Evidence has been stored privately for manual review. It is not verified.");
   setFileRequest(null);await load();
  }catch(e){setError(e instanceof Error?e.message:"Private evidence upload was not completed.");}
  finally{setBusy("");}
 }
 async function submitFollowup(requestId:string){
  const responseText=(followup[requestId]||"").trim();
  if(responseText.length<3){setError("Your response must contain at least 3 characters.");return;}
  setBusy("reply:"+requestId);setError("");setNotice("");
  try{const body=await call("candidate-identity-review-followup","POST",{request_id:requestId,response:responseText});setNotice(body.message||"Your identity-review follow-up was recorded.");setFollowup(v=>({...v,[requestId]:""}));await load();}
  catch(e){setError(e instanceof Error?e.message:"Follow-up was not recorded.");}
  finally{setBusy("");}
 }
 const openRequest=requests.find(r=>["PENDING","NEEDS_INFORMATION"].includes(r.request_status));
 return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
  <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8"><p className="text-xs font-bold uppercase tracking-widest text-amber-300">Kingsmen · Identity and account integrity</p><h1 className="mt-2 text-3xl font-black">Identity verification review</h1><p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">Request a manual review, securely upload your evidence, and follow its progress. Submission is not verification. Only an authorised Kingsmen reviewer can accept evidence and record an identity decision.</p><div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={()=>void load()} disabled={loading||Boolean(busy)} className="rounded-xl bg-amber-300 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">{loading?"Checking review status…":"Refresh my review status"}</button><a href="/candidate/profile" className="rounded-xl border border-slate-500 px-5 py-3 text-sm font-semibold text-white">Profile and consent</a><a href="/candidate/support" className="rounded-xl border border-slate-500 px-5 py-3 text-sm font-semibold text-white">General support</a></div></header>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}{notice&&!error&&<p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">{notice}</p>}
  <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-bold">Request identity review</h2><p className="mt-1 text-sm leading-6 text-slate-600">Use the exact Kingsmen candidate reference already assigned to your account. If you do not know it, do not invent one; contact support for account recovery.</p><form onSubmit={createRequest} className="mt-4 grid gap-4 sm:grid-cols-2">
   <label className="grid gap-2 text-sm font-semibold">Candidate reference<input required minLength={2} maxLength={120} value={candidateReference} onChange={e=>setCandidateReference(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="Your existing Kingsmen reference"/></label>
   <label className="grid gap-2 text-sm font-semibold">Full name<input required minLength={2} maxLength={160} value={claimantName} onChange={e=>setClaimantName(e.target.value)} autoComplete="name" className="rounded-xl border border-slate-300 px-3 py-3 font-normal"/></label>
   <label className="grid gap-2 text-sm font-semibold sm:col-span-2">Reason for review / account-link issue<textarea required minLength={3} maxLength={1200} rows={3} value={claimantMessage} onChange={e=>setClaimantMessage(e.target.value)} className="rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="Explain the account-link or identity issue without including passwords or one-time codes."/></label>
   <div className="sm:col-span-2"><button disabled={Boolean(busy)||!candidateReference.trim()||!claimantName.trim()||claimantMessage.trim().length<3} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{busy==="create"?"Submitting request…":"Submit for manual review"}</button></div>
  </form></section>
  <section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">My review history</h2><span className="text-sm text-slate-500">{requests.length} request(s)</span></div>
   {loading&&<p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Loading your private review history…</p>}
   {!loading&&requests.length===0&&!error&&<p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No identity-review requests are recorded for this signed-in account.</p>}
   {requests.map(item=><article key={item.id} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Request {item.id}</p><h3 className="mt-1 text-lg font-bold">Reference {item.candidate_reference||"awaiting verified reference"}</h3><p className="mt-1 text-xs text-slate-500">Created {new Date(item.created_at).toLocaleString()}{item.updated_at?" · updated "+new Date(item.updated_at).toLocaleString():""}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{stateLabel(item.request_status)}</span></div>
    {item.claimant_message&&<p className="rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">{item.claimant_message}</p>}
    {item.reviewer_note&&<p className="text-sm leading-6 text-slate-700"><strong>Reviewer note:</strong> {item.reviewer_note}</p>}
    {item.candidate_response&&<p className="text-sm leading-6 text-slate-700"><strong>Last response:</strong> {item.candidate_response}</p>}
    <div><h4 className="font-bold">Private evidence ({item.evidence?.length||0})</h4>{!item.evidence?.length&&<p className="mt-1 text-sm text-slate-500">No evidence files uploaded.</p>}{item.evidence?.map(ev=><div key={ev.id} className="mt-2 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-3"><div><p className="break-all text-sm font-semibold">{ev.original_filename}</p><p className="mt-1 text-xs text-slate-500">{ev.mime_type} · {(ev.size_bytes/1024/1024).toFixed(2)} MiB</p><p className="mt-1 text-xs font-bold uppercase">{stateLabel(ev.review_status)}</p>{ev.reviewer_note&&<p className="mt-2 text-sm text-slate-700">{ev.reviewer_note}</p>}</div>{ev.review_status==="PENDING"&&<p className="text-xs text-slate-500">Awaiting authorised inspection</p>}</div>)}</div>
    {["PENDING","NEEDS_INFORMATION"].includes(item.request_status)&&<section className="space-y-3 rounded-xl bg-slate-50 p-4"><h4 className="font-bold">Add evidence or respond</h4><label className="grid gap-2 text-sm font-semibold">Upload private evidence (PDF/JPEG/PNG, up to 8 MiB)<input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={Boolean(busy)} onChange={e=>void uploadEvidence(item.id,e)} className="rounded-xl border border-slate-300 bg-white p-3 text-sm"/></label><label className="grid gap-2 text-sm font-semibold">Respond to a reviewer request<textarea value={followup[item.id]||""} onChange={e=>setFollowup(v=>({...v,[item.id]:e.target.value}))} minLength={3} maxLength={1200} rows={2} className="rounded-xl border border-slate-300 bg-white px-3 py-3 font-normal" placeholder="Provide the requested clarification."/></label><button type="button" onClick={()=>void submitFollowup(item.id)} disabled={Boolean(busy)||(followup[item.id]||"").trim().length<3} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy==="reply:"+item.id?"Submitting response…":"Submit response to reviewer"}</button></section>}
   </article>)}
  </section>
  <p className="text-xs leading-5 text-slate-500">Identity evidence is private. Kingsmen does not automatically verify identity from an upload; approval requires reviewer inspection, accepted evidence and an audit-backed decision. Never upload passwords, PINs or one-time codes.</p>
 </main>;
}