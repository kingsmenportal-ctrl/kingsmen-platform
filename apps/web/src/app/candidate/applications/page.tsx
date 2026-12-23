"use client";
import { useCallback, useEffect, useState } from "react";

const TRACKER_STATUSES = [
  ["SAVED","Saved"],["PREPARING","Preparing"],["READY_TO_APPLY","Ready to apply"],
  ["SUBMITTED_CANDIDATE_REPORTED","Submitted — candidate reported"]
] as const;
const ITEM_STATUSES = [
  ["NOT_STARTED","Not started"],["IN_PROGRESS","In progress"],
  ["READY_CANDIDATE_REPORTED","Ready — candidate reported"]
] as const;
type Tracker = {
  id:string; status:string; candidate_note:string; evidence_reference:string; created_at:string; updated_at:string;
  candidate_workspace_saved_opportunities?: {id:string;title:string;organisation:string;official_url:string;pathway:string;closing_date:string|null}|null;
};
type ChecklistItem = {
  id:string; tracker_id:string; item_type:string; title:string; candidate_note:string; official_source_url:string;
  evidence_reference:string; status:string; required_by_candidate:boolean; due_date:string|null;
};
type Target = {
  id:string; target_key:string; pathway_type:string; provider_name:string; programme_or_role:string;
  provider_application_url:string; source_reference:string; source_confidence:string; planning_status:string;
  application_id:string|null; created_at:string; updated_at:string;
};
type ParentApplication = {id:string;application_ref:string;pathway_type:string;status:string;readiness_status:string;readiness_snapshot:Record<string,unknown>|null;created_at:string;updated_at:string};
type ResponseBody = {
  ready?:boolean; error?:string; code?:string; message?:string; trackers?:Tracker[]; items?:ChecklistItem[];
  masterTargets?:Target[]; parentApplications?:ParentApplication[]; masterEvents?:Record<string,unknown>[];
  applicationEvents?:Record<string,unknown>[]; tracker?:Tracker; item?:ChecklistItem; application?:Record<string,unknown>;
};
type CaoChoice = {
  id: string; cao_choice_ref: string; candidate_application_id: string; choice_number: number;
  institution_name: string; programme_name: string; cao_programme_code: string | null;
  source_url: string | null; source_confidence_band: string; choice_status: string;
  created_at: string; updated_at: string;
};
type MasterResponse = {
  ok?: boolean; allowed?: boolean; code?: string; error?: string; message?: string;
  application?: Record<string, unknown>; choices?: CaoChoice[]; choice?: CaoChoice;
};
type CaoEdit = { institutionName: string; programmeName: string; caoProgrammeCode: string; sourceUrl: string };
type CaoState = { allowed: boolean; choices: CaoChoice[]; message?: string; loading?: boolean; error?: string };
const CAO_SLOTS = [1, 2, 3, 4, 5, 6] as const;
function caoDraftKey(applicationId: string, slot: number) { return applicationId + ":" + slot; }
function toCaoEdit(choice?: CaoChoice): CaoEdit {
  return { institutionName: choice?.institution_name || "", programmeName: choice?.programme_name || "",
    caoProgrammeCode: choice?.cao_programme_code || "", sourceUrl: choice?.source_url || "" };
}
type Edit = {status:string;note:string;evidence:string};
type ItemEdit = {status:string;note:string;evidence:string};
function token():string|null {
  try{const raw=localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token");const v=raw?JSON.parse(raw):null;return typeof v?.access_token==="string"?v.access_token:null;}
  catch{return null;}
}
function pathLabel(value:string){return ({HIGHER_EDUCATION:"Higher Education",TVET:"TVET",SETA:"SETA programmes & learnerships",SETA_LEARNERSHIP:"SETA programmes & learnerships",INTERNSHIP:"Internships",APPRENTICESHIP:"Apprenticeships",EMPLOYMENT:"Employment",higher_education:"Higher Education",tvet:"TVET",seta_learnership:"SETA programmes & learnerships",internship:"Internships",apprenticeship:"Apprenticeships",employment:"Employment"} as Record<string,string>)[value]||value.replaceAll("_"," ");}
export default function CandidateApplicationsPage(){
  const [trackers,setTrackers]=useState<Tracker[]>([]);
  const [items,setItems]=useState<ChecklistItem[]>([]);
  const [targets,setTargets]=useState<Target[]>([]);
  const [parentApplications,setParentApplications]=useState<ParentApplication[]>([]);
  const [caoStates,setCaoStates]=useState<Record<string,CaoState>>({});
  const [caoDrafts,setCaoDrafts]=useState<Record<string,CaoEdit>>({});
  const [trackerEdits,setTrackerEdits]=useState<Record<string,Edit>>({});
  const [itemEdits,setItemEdits]=useState<Record<string,ItemEdit>>({});
  const [newItemTracker,setNewItemTracker]=useState<string>("");
  const [newItemTitle,setNewItemTitle]=useState("");
  const [newItemType,setNewItemType]=useState("TASK");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const call=useCallback(async(action:string,payload:Record<string,unknown>={})=>{
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,t=token();
    if(!url||!key)throw new Error("The Kingsmen application service is not configured for this deployment.");
    if(!t)throw new Error("Sign in to access your application workspace.");
    const r=await fetch(url.replace(/\/+$/,"")+"/functions/v1/candidate-application-preparation",{
      method:"POST",headers:{apikey:key,Authorization:"Bearer "+t,"Content-Type":"application/json"},
      body:JSON.stringify({action,...payload}),cache:"no-store"
    });
    const body:ResponseBody=await r.json().catch(()=>({}));
    if(!r.ok||body.ready===false)throw new Error([body.error||"Application request failed ("+r.status+").",body.code?"["+body.code+"]":""].filter(Boolean).join(" "));
    return body;
  },[]);

  const callMaster=useCallback(async(action:string,payload:Record<string,unknown>={})=>{
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,t=token();
    if(!url||!key)throw new Error("The Kingsmen parent-application service is not configured.");
    if(!t)throw new Error("Sign in to prepare a parent application or manage CAO choices.");
    const r=await fetch(url.replace(/\/+$/,"")+"/functions/v1/candidate-master-applications",{
      method:"POST",headers:{apikey:key,Authorization:"Bearer "+t,"Content-Type":"application/json"},
      body:JSON.stringify({action,...payload}),cache:"no-store"
    });
    const body:MasterResponse=await r.json().catch(()=>({}));
    if(!r.ok||body.ok!==true)throw new Error([body.error||"Parent application request failed ("+r.status+").",body.code?"["+body.code+"]":""].filter(Boolean).join(" "));
    return body;
  },[]);

  const refreshCaoChoices=useCallback(async(applicationId:string)=>{
    setCaoStates(current=>({...current,[applicationId]:{...(current[applicationId]||{allowed:false,choices:[]}),loading:true,error:undefined}}));
    try{
      const body=await callMaster("list_cao_choices",{applicationId});
      const state:CaoState={allowed:body.allowed===true,choices:Array.isArray(body.choices)?body.choices:[],message:body.message,loading:false};
      setCaoStates(current=>({...current,[applicationId]:state}));
      setCaoDrafts(current=>{
        const next={...current};
        for(const choice of state.choices)next[caoDraftKey(applicationId,choice.choice_number)]=toCaoEdit(choice);
        return next;
      });
      return state;
    }catch(e){
      const message=e instanceof Error?e.message:"CAO choices could not be loaded.";
      setCaoStates(current=>({...current,[applicationId]:{allowed:false,choices:[],loading:false,error:message}}));
      return null;
    }
  },[callMaster]);

  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const body=await call("load");
      const loadedTrackers=Array.isArray(body.trackers)?body.trackers:[];
      const loadedItems=Array.isArray(body.items)?body.items:[];
      setTrackers(loadedTrackers);setItems(loadedItems);
      setTargets(Array.isArray(body.masterTargets)?body.masterTargets:[]);
      setParentApplications(Array.isArray(body.parentApplications)?body.parentApplications:[]);
      setTrackerEdits(Object.fromEntries(loadedTrackers.map(t=>[t.id,{status:t.status,note:t.candidate_note||"",evidence:t.evidence_reference||""}])));
      setItemEdits(Object.fromEntries(loadedItems.map(i=>[i.id,{status:i.status,note:i.candidate_note||"",evidence:i.evidence_reference||""}])));
      if(body.message)setNotice(body.message);
      const caoParents=(Array.isArray(body.parentApplications)?body.parentApplications:[]).filter(app=>app.pathway_type==="HIGHER_EDUCATION");
      void Promise.all(caoParents.map(app=>refreshCaoChoices(app.id)));
    }catch(e){setError(e instanceof Error?e.message:"Could not load application records.");}
    finally{setLoading(false);}
  },[call,refreshCaoChoices]);
  useEffect(()=>{void load();},[load]);

  async function saveTracker(id:string){
    const edit=trackerEdits[id];if(!edit)return;
    if(edit.status==="SUBMITTED_CANDIDATE_REPORTED"&&!edit.evidence.trim()){setError("Add your submission evidence reference before recording a candidate-reported submission.");return;}
    setBusy(true);setError("");setNotice("");
    try{const body=await call("update_tracker",{tracker_id:id,status:edit.status,candidate_note:edit.note,evidence_reference:edit.evidence});setNotice(body.message||"Application tracker updated.");await load();}
    catch(e){setError(e instanceof Error?e.message:"Could not save tracker status.");}
    finally{setBusy(false);}
  }
  async function saveItem(id:string){
    const edit=itemEdits[id];if(!edit)return;
    if(edit.status==="READY_CANDIDATE_REPORTED"&&!edit.evidence.trim()){setError("Add an evidence reference before marking this checklist item candidate-reported ready.");return;}
    setBusy(true);setError("");setNotice("");
    try{const body=await call("update_item",{item_id:id,status:edit.status,candidate_note:edit.note,evidence_reference:edit.evidence});setNotice(body.message||"Checklist progress saved.");await load();}
    catch(e){setError(e instanceof Error?e.message:"Could not save checklist progress.");}
    finally{setBusy(false);}
  }
  async function addItem(e:React.FormEvent){
    e.preventDefault();if(!newItemTracker||newItemTitle.trim().length<2){setError("Choose an application tracker and provide a checklist title.");return;}
    setBusy(true);setError("");setNotice("");
    try{await call("add_item",{tracker_id:newItemTracker,item_type:newItemType,title:newItemTitle.trim(),candidate_note:"",official_source_url:""});setNewItemTitle("");setNotice("Checklist item added to your tracker.");await load();}
    catch(e){setError(e instanceof Error?e.message:"Could not add checklist item.");}
    finally{setBusy(false);}
  }
  async function prepareTarget(target:Target){
    setBusy(true);setError("");setNotice("");
    try{const body=await callMaster("prepare_target",{targetKey:target.target_key});setNotice(body.message||"Kingsmen parent application draft prepared from a current, verified target. Nothing was submitted to the provider.");await load();}
    catch(e){setError(e instanceof Error?e.message:"The parent application could not be prepared.");}
    finally{setBusy(false);}
  }

  function updateCaoDraft(applicationId:string,slot:number,field:keyof CaoEdit,value:string){
    const key=caoDraftKey(applicationId,slot);
    setCaoDrafts(current=>({...current,[key]:{...(current[key]||toCaoEdit()),[field]:value}}));
  }

  async function saveCaoChoice(applicationId:string,slot:number){
    const edit=caoDrafts[caoDraftKey(applicationId,slot)]||toCaoEdit();
    if(edit.institutionName.trim().length<2||edit.programmeName.trim().length<2){setError("Enter both an institution and a programme for each CAO choice.");return;}
    if(edit.sourceUrl.trim()&&!/^https:\/\//i.test(edit.sourceUrl.trim())){setError("The optional programme source must be an HTTPS URL.");return;}
    setBusy(true);setError("");setNotice("");
    try{
      const body=await callMaster("save_cao_choice",{applicationId,choiceNumber:slot,institutionName:edit.institutionName.trim(),programmeName:edit.programmeName.trim(),caoProgrammeCode:edit.caoProgrammeCode.trim(),sourceUrl:edit.sourceUrl.trim()||null});
      setNotice(body.message||"CAO choice saved as a draft child of this parent application. Nothing was submitted to CAO.");
      await refreshCaoChoices(applicationId);
    }catch(e){setError(e instanceof Error?e.message:"CAO choice could not be saved.");}
    finally{setBusy(false);}
  }

  async function deleteCaoChoice(applicationId:string,choice:CaoChoice){
    if(choice.choice_status!=="DRAFT"){setError("Only draft CAO choices may be removed from this portal.");return;}
    setBusy(true);setError("");setNotice("");
    try{
      const body=await callMaster("delete_cao_choice",{applicationId,choiceId:choice.id});
      setNotice(body.message||"Draft CAO choice removed. The parent application was preserved.");
      await refreshCaoChoices(applicationId);
    }catch(e){setError(e instanceof Error?e.message:"CAO choice could not be removed.");}
    finally{setBusy(false);}
  }

  return <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
    <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
      <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Kingsmen · Application lifecycle</p>
      <h1 className="mt-2 text-3xl font-black">Applications and preparation tracker</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">Continue saved routes, prepare pathway-specific checklists, and record your own progress. Kingsmen preserves parent applications and an evidence timeline. Provider submission, receipt and outcome remain distinct facts.</p>
      <div className="mt-5 flex flex-wrap gap-3"><a href="/candidate/opportunity-matches" className="rounded-xl bg-amber-300 px-4 py-3 text-sm font-bold text-slate-950">Find verified opportunities</a><a href="/candidate/profile" className="rounded-xl border border-slate-500 px-4 py-3 text-sm font-semibold text-white">Open my profile</a><a href="/candidate/documents" className="rounded-xl border border-slate-500 px-4 py-3 text-sm font-semibold text-white">Open Document Vault</a></div>
    </header>
    {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {notice&&<p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">{notice}</p>}
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold">Parent application targets</h2><button type="button" onClick={()=>void load()} disabled={loading||busy} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">{loading?"Loading…":"Refresh"}</button></div>
      {!loading&&targets.length===0&&<p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No verified opportunity targets are saved for this candidate yet. Start from the verified opportunity feed to create a target and parent application draft.</p>}
      <div className="grid gap-4 md:grid-cols-2">{targets.map(target=>{const parent=parentApplications.find(p=>p.id===target.application_id);return <article key={target.id} className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap gap-2"><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{pathLabel(target.pathway_type)}</span><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{target.planning_status.replaceAll("_"," ")}</span></div>
        <h3 className="mt-3 text-lg font-bold">{target.programme_or_role}</h3><p className="mt-1 text-sm text-slate-600">{target.provider_name}</p>
        <p className="mt-2 text-xs text-slate-500">Source confidence: {target.source_confidence.replaceAll("_"," ")}. This value records the saved target, not a fresh availability check.</p>
        {target.source_reference&&<p className="mt-2 break-words text-xs text-slate-500">{target.source_reference}</p>}
        {target.provider_application_url&&/^https:\/\//i.test(target.provider_application_url)&&<a href={target.provider_application_url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Recheck official source ↗</a>}
        {parent?<div className="mt-4 space-y-4 rounded-xl bg-slate-50 p-3">
          <div><p className="text-sm font-bold">{parent.application_ref}</p><p className="mt-1 text-xs text-slate-600">Parent application: {parent.status.replaceAll("_"," ")} · Readiness: {parent.readiness_status.replaceAll("_"," ")}</p><p className="mt-2 text-xs text-slate-600">These are Kingsmen preparation states, not provider confirmation.</p></div>
          {parent.pathway_type==="HIGHER_EDUCATION"&&caoStates[parent.id]?.allowed&&<section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <div><h4 className="font-bold">CAO programme choices</h4><p className="mt-1 text-xs leading-5 text-slate-600">One parent application, up to six child choices. Candidate-entered choices remain drafts; a link does not prove eligibility or current availability, and nothing is submitted to CAO here.</p></div>
            {caoStates[parent.id]?.error&&<p role="alert" className="text-sm text-red-700">{caoStates[parent.id]?.error}</p>}
            {CAO_SLOTS.map(slot=>{
              const existing=caoStates[parent.id]?.choices.find(choice=>choice.choice_number===slot);
              const draft=caoDrafts[caoDraftKey(parent.id,slot)]||toCaoEdit(existing);
              const locked=Boolean(existing&&existing.choice_status!=="DRAFT");
              return <div key={slot} className="space-y-3 rounded-xl border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="text-sm font-bold">Choice {slot}{existing?" · "+existing.choice_status.replaceAll("_"," "):" · empty slot"}</h5>{existing&&<span className="text-xs text-slate-500">Confidence {existing.source_confidence_band} · draft status {existing.choice_status}</span>}</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-xs font-semibold">Institution<input value={draft.institutionName} maxLength={200} disabled={locked||busy} onChange={e=>updateCaoDraft(parent.id,slot,"institutionName",e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" placeholder="Institution name"/></label>
                  <label className="grid gap-1 text-xs font-semibold">Programme / qualification<input value={draft.programmeName} maxLength={200} disabled={locked||busy} onChange={e=>updateCaoDraft(parent.id,slot,"programmeName",e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" placeholder="Programme name"/></label>
                  <label className="grid gap-1 text-xs font-semibold">CAO programme code (optional)<input value={draft.caoProgrammeCode} maxLength={60} disabled={locked||busy} onChange={e=>updateCaoDraft(parent.id,slot,"caoProgrammeCode",e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" placeholder="Official code, if known"/></label>
                  <label className="grid gap-1 text-xs font-semibold">Official programme source (optional)<input type="url" value={draft.sourceUrl} maxLength={2048} disabled={locked||busy} onChange={e=>updateCaoDraft(parent.id,slot,"sourceUrl",e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" placeholder="https://…"/></label>
                </div>
                <div className="flex flex-wrap gap-2">{!locked&&<button type="button" onClick={()=>void saveCaoChoice(parent.id,slot)} disabled={busy||draft.institutionName.trim().length<2||draft.programmeName.trim().length<2} className="rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{existing?"Save choice draft":"Add choice draft"}</button>}{existing&&existing.choice_status==="DRAFT"&&<button type="button" onClick={()=>void deleteCaoChoice(parent.id,existing)} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40">Remove draft</button>}</div>
              </div>;
            })}
            <p className="text-xs leading-5 text-slate-500">CAO submission is not available from this editor. Before any external submission, the candidate must confirm the final order and an authorised workflow must supply provider-specific submission and receipt evidence.</p>
          </section>}
          {parent.pathway_type==="HIGHER_EDUCATION"&&caoStates[parent.id]?.loading&&<p className="text-xs text-slate-500">Checking whether this verified parent uses the CAO route…</p>}
        </div>:<button type="button" onClick={()=>void prepareTarget(target)} disabled={busy} className="mt-4 rounded-lg bg-slate-950 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Prepare parent application</button>}
      </article>;})}</div>
    </section>
    <section className="space-y-4">
      <h2 className="text-xl font-bold">Preparation trackers</h2>
      {!loading&&trackers.length===0&&<p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Trackers appear when a verified saved opportunity is connected to the preparation engine.</p>}
      {trackers.map(tracker=>{const opportunity=tracker.candidate_workspace_saved_opportunities;const edit=trackerEdits[tracker.id]||{status:tracker.status,note:tracker.candidate_note||"",evidence:tracker.evidence_reference||""};const checklist=items.filter(item=>item.tracker_id===tracker.id);return <article key={tracker.id} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-bold">{opportunity?.title||"Application preparation tracker"}</h3><p className="mt-1 text-sm text-slate-600">{opportunity?.organisation||"Official provider not available"}{opportunity?.pathway?" · "+pathLabel(opportunity.pathway):""}</p><p className="mt-1 text-xs text-slate-500">Closing date on saved record: {opportunity?.closing_date||"Not recorded here; recheck official source."}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{tracker.status.replaceAll("_"," ")}</span></div>
        <div className="grid gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-3">
          <label className="grid gap-1 text-xs font-semibold">Progress status<select value={edit.status} onChange={e=>setTrackerEdits(cur=>({...cur,[tracker.id]:{...edit,status:e.target.value}}))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">{TRACKER_STATUSES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
          <label className="grid gap-1 text-xs font-semibold md:col-span-2">Evidence reference (required for candidate-reported submission)<input value={edit.evidence} onChange={e=>setTrackerEdits(cur=>({...cur,[tracker.id]:{...edit,evidence:e.target.value}}))} maxLength={500} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" placeholder="Your receipt/reference or evidence location"/></label>
          <label className="grid gap-1 text-xs font-semibold md:col-span-3">Candidate notes<textarea value={edit.note} onChange={e=>setTrackerEdits(cur=>({...cur,[tracker.id]:{...edit,note:e.target.value}}))} rows={2} maxLength={1200} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"/></label>
          <div className="md:col-span-3"><button type="button" onClick={()=>void saveTracker(tracker.id)} disabled={busy} className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Save tracker progress</button>{edit.status==="SUBMITTED_CANDIDATE_REPORTED"&&<p className="mt-2 text-xs text-amber-800">This records only your report. It does not confirm provider receipt.</p>}</div>
        </div>
        <div><h4 className="font-bold">Pathway-specific checklist ({checklist.length})</h4><div className="mt-3 space-y-3">{checklist.map(item=>{const ie=itemEdits[item.id]||{status:item.status,note:item.candidate_note||"",evidence:item.evidence_reference||""};return <div key={item.id} className="rounded-xl border border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{item.title}</p><span className="text-xs text-slate-500">{item.item_type}{item.required_by_candidate?" · required":" · optional"}</span></div>
          <div className="mt-3 grid gap-3 md:grid-cols-3"><label className="grid gap-1 text-xs font-semibold">Item status<select value={ie.status} onChange={e=>setItemEdits(cur=>({...cur,[item.id]:{...ie,status:e.target.value}}))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal">{ITEM_STATUSES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label className="grid gap-1 text-xs font-semibold md:col-span-2">Evidence reference (needed when ready)<input value={ie.evidence} onChange={e=>setItemEdits(cur=>({...cur,[item.id]:{...ie,evidence:e.target.value}}))} maxLength={1000} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"/></label><label className="grid gap-1 text-xs font-semibold md:col-span-3">Your notes<textarea value={ie.note} onChange={e=>setItemEdits(cur=>({...cur,[item.id]:{...ie,note:e.target.value}}))} maxLength={1200} rows={2} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"/></label></div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">{item.official_source_url&&/^https:\/\//i.test(item.official_source_url)&&<a href={item.official_source_url} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold underline">Official source ↗</a>}<button type="button" onClick={()=>void saveItem(item.id)} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">Save checklist item</button></div>
        </div>;})}</div></div>
        <form onSubmit={addItem} className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-[1fr_auto_auto]"><input type="hidden" value={newItemTracker} readOnly/><label className="grid gap-1 text-xs font-semibold">Add a checklist item<input value={newItemTitle} onChange={e=>{setNewItemTitle(e.target.value);setNewItemTracker(tracker.id);}} onFocus={()=>setNewItemTracker(tracker.id)} required minLength={2} maxLength={160} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal" placeholder="e.g. Confirm the programme closing date"/></label><label className="grid gap-1 text-xs font-semibold">Item type<select value={newItemType} onChange={e=>setNewItemType(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"><option value="TASK">Task</option><option value="DOCUMENT">Document</option></select></label><button type="submit" disabled={busy||newItemTracker!==tracker.id||newItemTitle.trim().length<2} className="self-end rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-40">Add item</button></form>
      </article>;})}
    </section>
    <p className="text-xs leading-5 text-slate-500">Kingsmen does not submit to providers from this tracker. Candidate-reported statuses remain separate from provider-confirmed receipts and decisions. CAO must remain one parent application with choices as child records; choice editing is not exposed on this tracker yet.</p>
  </main>;
}