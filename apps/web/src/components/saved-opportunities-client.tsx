"use client";
import { useCallback, useEffect, useState } from "react";
type SavedRoute={id:string;title:string;organisation:string;official_url:string;pathway:string;closing_date:string|null};
type Tracker={id:string;status:string;candidate_workspace_saved_opportunities?:SavedRoute|null};
type Target={id:string;target_key:string;pathway_type:string;provider_name:string;programme_or_role:string;provider_application_url:string;source_confidence:string;planning_status:string;application_id:string|null;created_at:string};
type Card={id:string;title:string;provider:string;url:string;pathway:string;closingDate:string|null;status:string;confidence?:string;applicationId?:string|null};
type ResponseBody={ready?:boolean;error?:string;code?:string;message?:string;trackers?:Tracker[];masterTargets?:Target[]};
function getToken():string|null{try{const raw=localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token"),v=raw?JSON.parse(raw):null;return typeof v?.access_token==="string"?v.access_token:null;}catch{return null;}}
function label(value:string){return ({HIGHER_EDUCATION:"Higher Education",TVET:"TVET",SETA:"SETA programmes & learnerships",SETA_LEARNERSHIP:"SETA programmes & learnerships",INTERNSHIP:"Internships",APPRENTICESHIP:"Apprenticeships",EMPLOYMENT:"Employment",higher_education:"Higher Education",tvet:"TVET",seta_learnership:"SETA programmes & learnerships",internship:"Internships",apprenticeship:"Apprenticeships",employment:"Employment"} as Record<string,string>)[value]||value.replaceAll("_"," ");}
export default function SavedOpportunitiesClient(){
 const [items,setItems]=useState<Card[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");setNotice("");
  try{
   const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,token=getToken();
   if(!url||!key)throw new Error("Kingsmen application services are not configured for this deployment.");
   if(!token)throw new Error("Sign in to view your saved opportunities.");
   const response=await fetch(url.replace(/\/+$/,"")+"/functions/v1/candidate-application-preparation",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({action:"load"}),cache:"no-store"});
   const body:ResponseBody=await response.json().catch(()=>({}));
   if(!response.ok||body.ready!==true)throw new Error([body.error||"Saved opportunities could not be loaded ("+response.status+").",body.code?"["+body.code+"]":""].filter(Boolean).join(" "));
   const cards:Card[]=[],urls=new Set<string>();
   for(const tracker of body.trackers||[]){
    const saved=tracker.candidate_workspace_saved_opportunities;
    if(saved&&saved.id){cards.push({id:"saved:"+saved.id,title:saved.title,provider:saved.organisation,url:saved.official_url,pathway:saved.pathway,closingDate:saved.closing_date,status:tracker.status});if(saved.official_url)urls.add(saved.official_url);}
   }
   for(const target of body.masterTargets||[]){
    const officialUrl=target.provider_application_url||"";
    if(officialUrl&&!urls.has(officialUrl)){
     cards.push({id:"target:"+target.id,title:target.programme_or_role,provider:target.provider_name,url:officialUrl,pathway:target.pathway_type,closingDate:null,status:target.planning_status,confidence:target.source_confidence,applicationId:target.application_id});
     urls.add(officialUrl);
    }
   }
   setItems(cards);
   if(body.message)setNotice(body.message);
  }catch(e){setError(e instanceof Error?e.message:"Could not load saved opportunities.");}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void load();},[load]);
 return <main className="mx-auto max-w-5xl space-y-5 px-4 py-10">
  <header className="rounded-3xl bg-slate-950 p-7 text-white sm:p-8"><p className="text-xs font-bold uppercase tracking-widest text-amber-300">Kingsmen · Saved application targets</p><h1 className="mt-2 text-3xl font-black">Saved opportunities</h1><p className="mt-3 text-sm leading-6 text-slate-200">This view is connected to the application preparation service. Saved target status is not proof that a listing is still open; recheck the official source before acting.</p><div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={()=>void load()} disabled={loading} className="rounded-xl bg-amber-300 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">{loading?"Loading…":"Refresh saved targets"}</button><a href="/candidate/applications" className="rounded-xl border border-slate-500 px-5 py-3 text-sm font-semibold text-white">Open application tracker</a><a href="/candidate/opportunity-matches" className="rounded-xl border border-slate-500 px-5 py-3 text-sm font-semibold text-white">Find more opportunities</a></div></header>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
  {notice&&!error&&<p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">{notice}</p>}
  {!loading&&!error&&items.length===0&&<section className="rounded-2xl border border-slate-200 bg-white p-6"><h2 className="font-bold text-slate-900">No saved targets are available</h2><p className="mt-2 text-sm leading-6 text-slate-600">Save a current, verified match from Kingsmen’s opportunity feed. A target may require authorised identity verification and active processing consent.</p><a href="/candidate/opportunity-matches" className="mt-4 inline-flex rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white">Explore verified matches</a></section>}
  <section className="grid gap-4 md:grid-cols-2">{items.map(item=><article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5">
   <div className="flex flex-wrap gap-2"><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{label(item.pathway)}</span><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">Workspace: {item.status.replaceAll("_"," ")}</span></div>
   <h2 className="mt-3 text-lg font-bold text-slate-950">{item.title||"Saved application target"}</h2><p className="mt-1 text-sm text-slate-600">{item.provider}</p>
   {item.closingDate&&<p className="mt-3 text-sm text-slate-700">Closing date on saved record: {new Date(item.closingDate).toLocaleDateString()}</p>}
   {item.confidence&&<p className="mt-2 text-xs text-slate-500">Saved source confidence: {item.confidence.replaceAll("_"," ")}. This does not represent a new freshness check.</p>}
   <div className="mt-4 flex flex-wrap gap-3">{item.url&&/^https:\/\//i.test(item.url)&&<a href={item.url} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white">Recheck official source ↗</a>}<a href="/candidate/applications" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800">Continue preparation</a></div>
  </article>)}</section>
  <p className="text-xs leading-5 text-slate-500">Kingsmen does not remove application history when consent is withdrawn. Candidate-accessible target deletion is not available in the existing service contract; use the application tracker to manage progress and request authorised support for record corrections.</p>
 </main>;
}