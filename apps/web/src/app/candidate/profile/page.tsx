"use client";
import { useCallback, useEffect, useState } from "react";

const PATHWAYS = [
  ["higher_education", "Higher Education"],
  ["tvet", "TVET"],
  ["seta_learnership", "SETA programmes & learnerships"],
  ["internship", "Internships"],
  ["apprenticeship", "Apprenticeships"],
  ["employment", "Employment"]
] as const;
type Profile = {
  displayName: string;
  phone: string;
  province: string;
  highestQualification: string;
  studyInterests: string;
  employmentInterests: string;
  preferredLocation: string;
};
type ProfileResponse = {
  ok?: boolean; profile?: Partial<Profile>; pathwayPreferences?: string[];
  consent?: { status?: string; version?: string | null; grantedAt?: string | null; text?: string };
  completeness?: { completed: number; required: number; percent: number; missing: string[] };
  identityStatus?: string; candidateReference?: string | null; savedAt?: string | null;
  persistence?: string; message?: string; error?: string; code?: string;
};
const EMPTY: Profile = { displayName:"", phone:"", province:"", highestQualification:"", studyInterests:"", employmentInterests:"", preferredLocation:"" };
function getToken(): string | null {
  try { const raw=localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token"); const parsed=raw?JSON.parse(raw):null; return typeof parsed?.access_token==="string" ? parsed.access_token : null; }
  catch { return null; }
}
export default function CandidateProfilePage() {
  const [profile,setProfile]=useState<Profile>(EMPTY);
  const [pathwayPreferences,setPathwayPreferences]=useState<string[]>([]);
  const [consentText,setConsentText]=useState("");
  const [consentStatus,setConsentStatus]=useState("NOT_LOADED");
  const [identityStatus,setIdentityStatus]=useState("UNKNOWN");
  const [candidateReference,setCandidateReference]=useState<string|null>(null);
  const [completeness,setCompleteness]=useState<ProfileResponse["completeness"]>();
  const [savedAt,setSavedAt]=useState<string|null>(null);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [consentAccepted,setConsentAccepted]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const request = useCallback(async (action:string, extra:Record<string,unknown>={}) => {
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const token=getToken();
    if(!url||!anonKey)throw new Error("The Kingsmen profile service is not configured for this deployment.");
    if(!token)throw new Error("Sign in to access your Kingsmen profile.");
    const response=await fetch(url.replace(/\/+$/,"")+"/functions/v1/candidate-master-profile",{
      method:"POST",headers:{apikey:anonKey,Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:JSON.stringify({action,...extra}),cache:"no-store"
    });
    const body:ProfileResponse=await response.json().catch(()=>({}));
    if(!response.ok||body.ok!==true)throw new Error([body.error||"Profile request failed ("+response.status+").",body.code? "["+body.code+"]":""].filter(Boolean).join(" "));
    return body;
  },[]);

  const applyResponse=useCallback((body:ProfileResponse)=>{
    setProfile({...EMPTY,...body.profile});
    setPathwayPreferences(Array.isArray(body.pathwayPreferences)?body.pathwayPreferences:[]);
    setConsentText(body.consent?.text||"");
    setConsentStatus(body.consent?.status||"UNKNOWN");
    setIdentityStatus(body.identityStatus||"UNKNOWN");
    setCandidateReference(body.candidateReference||null);
    setCompleteness(body.completeness);
    setSavedAt(body.savedAt||null);
    setConsentAccepted(body.consent?.status==="ACTIVE");
  },[]);

  const load=useCallback(async()=>{
    setLoading(true);setError("");setNotice("");
    try{const body=await request("load");applyResponse(body);if(body.message)setNotice(body.message);}
    catch(e){setError(e instanceof Error?e.message:"Could not load your profile.");}
    finally{setLoading(false);}
  },[request,applyResponse]);
  useEffect(()=>{void load();},[load]);

  function update<K extends keyof Profile>(key:K,value:Profile[K]){setProfile(current=>({...current,[key]:value}));}
  function togglePathway(value:string,checked:boolean){
    setPathwayPreferences(current=>checked?[...new Set([...current,value])]:current.filter(item=>item!==value));
  }
  async function save(e:React.FormEvent){
    e.preventDefault();setSaving(true);setError("");setNotice("");
    try{
      if(!consentAccepted)throw new Error("Accept the profile-processing consent before saving.");
      if(profile.displayName.trim().length<2)throw new Error("Enter your full name.");
      if(pathwayPreferences.length===0)throw new Error("Choose at least one Kingsmen pathway.");
      const body=await request("save",{profile,pathwayPreferences,consentAccepted:true});
      applyResponse(body);setNotice(body.message||"Profile saved and reloaded from the Kingsmen profile service.");
    }catch(e){setError(e instanceof Error?e.message:"Profile could not be saved.");}
    finally{setSaving(false);}
  }
  async function withdrawConsent(){
    if(!window.confirm("Withdraw profile-processing consent? Your saved profile will be preserved, but consent-dependent features may be restricted."))return;
    setError("");setNotice("");
    try{const body=await request("revoke_consent");setConsentStatus(body.consent?.status||"REVOKED");setConsentAccepted(false);setNotice(body.message||"Consent withdrawal recorded.");}
    catch(e){setError(e instanceof Error?e.message:"Consent could not be withdrawn.");}
  }
  return <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
    <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
      <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Kingsmen · Identity, profile & consent</p>
      <h1 className="mt-2 text-3xl font-black">Your reusable candidate profile</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">One consented profile supports opportunity discovery and preparation across all six pathways. Identity verification remains a separate authorised-review decision.</p>
      <div className="mt-4 flex flex-wrap gap-2 text-xs"><span className="rounded-full border border-slate-600 px-3 py-1">Identity: {identityStatus.replaceAll("_"," ")}</span><span className="rounded-full border border-slate-600 px-3 py-1">Consent: {consentStatus.replaceAll("_"," ")}</span>{candidateReference&&<span className="rounded-full border border-slate-600 px-3 py-1">Reference: {candidateReference}</span>}</div>
      {completeness&&<div className="mt-5"><div className="flex justify-between text-xs text-slate-300"><span>Profile completeness</span><span>{completeness.completed}/{completeness.required} · {completeness.percent}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-700"><div className="h-full rounded-full bg-amber-300" style={{width:completeness.percent+"%"}}/></div></div>}
    </header>
    {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {notice&&<p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">{notice}</p>}
    {loading?<p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-600">Loading your saved profile…</p>:<form onSubmit={save} className="space-y-6">
      <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <h2 className="text-lg font-bold sm:col-span-2">Personal and location details</h2>
        <label className="grid gap-2 text-sm font-semibold">Full name<input value={profile.displayName} required minLength={2} maxLength={120} onChange={e=>update("displayName",e.target.value)} autoComplete="name" className="rounded-xl border border-slate-300 px-3 py-3 font-normal"/></label>
        <label className="grid gap-2 text-sm font-semibold">Phone number (optional)<input value={profile.phone} maxLength={40} onChange={e=>update("phone",e.target.value)} autoComplete="tel" className="rounded-xl border border-slate-300 px-3 py-3 font-normal"/></label>
        <label className="grid gap-2 text-sm font-semibold">Province<input value={profile.province} maxLength={40} onChange={e=>update("province",e.target.value)} autoComplete="address-level1" className="rounded-xl border border-slate-300 px-3 py-3 font-normal"/></label>
        <label className="grid gap-2 text-sm font-semibold">Preferred location<input value={profile.preferredLocation} maxLength={120} onChange={e=>update("preferredLocation",e.target.value)} placeholder="Town, city or region" className="rounded-xl border border-slate-300 px-3 py-3 font-normal"/></label>
        <label className="grid gap-2 text-sm font-semibold sm:col-span-2">Highest qualification<input value={profile.highestQualification} maxLength={100} onChange={e=>update("highestQualification",e.target.value)} className="rounded-xl border border-slate-300 px-3 py-3 font-normal"/></label>
        <label className="grid gap-2 text-sm font-semibold sm:col-span-2">Study interests<textarea value={profile.studyInterests} maxLength={600} onChange={e=>update("studyInterests",e.target.value)} rows={3} className="rounded-xl border border-slate-300 px-3 py-3 font-normal"/></label>
        <label className="grid gap-2 text-sm font-semibold sm:col-span-2">Employment interests<textarea value={profile.employmentInterests} maxLength={600} onChange={e=>update("employmentInterests",e.target.value)} rows={3} className="rounded-xl border border-slate-300 px-3 py-3 font-normal"/></label>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-bold">Your six Kingsmen pathways</h2><p className="mt-1 text-sm text-slate-600">Select every pathway you want Kingsmen to use for matching and preparation.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">{PATHWAYS.map(([value,label])=><label key={value} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm font-medium"><input type="checkbox" checked={pathwayPreferences.includes(value)} onChange={e=>togglePathway(value,e.target.checked)} className="h-4 w-4"/>{label}</label>)}</div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-bold">Privacy and consent</h2>
        <p className="mt-3 text-sm leading-6 text-slate-700">{consentText||"Kingsmen processes the profile details you provide for candidate profile, opportunity discovery and application-preparation support. Do not put identity numbers or sensitive documents in this profile."}</p>
        <label className="mt-4 flex items-start gap-3 text-sm leading-6"><input type="checkbox" checked={consentAccepted} onChange={e=>setConsentAccepted(e.target.checked)} className="mt-1 h-4 w-4"/><span>I consent to Kingsmen processing this profile for candidate profile, opportunity discovery and application-preparation support under the privacy terms shown above. I understand that identity verification is separate.</span></label>
        <div className="mt-5 flex flex-wrap gap-3"><button disabled={saving} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{saving?"Saving profile…":"Save profile and consent"}</button><button type="button" onClick={()=>void load()} disabled={saving} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold">Reload from account</button>{consentStatus==="ACTIVE"&&<button type="button" onClick={()=>void withdrawConsent()} disabled={saving} className="rounded-xl border border-red-300 px-5 py-3 text-sm font-semibold text-red-800">Withdraw consent</button>}</div>
      </section>
    </form>}
    {savedAt&&<p className="text-xs text-slate-500">Last saved: {new Date(savedAt).toLocaleString()}</p>}
    <p className="text-xs leading-5 text-slate-500">Kingsmen uses authorised identity and consent checks. A profile save does not itself verify identity or submit an application. The backend remains authoritative for what the account can access.</p>
  </main>;
}