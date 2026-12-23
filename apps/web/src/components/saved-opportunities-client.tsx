"use client";
import { useCallback, useEffect, useState } from "react";
type SavedItem = { id:string; match_ref:string; opportunity_snapshot:{title?:string;provider?:string;official_link?:string;recommendation_summary?:string}; created_at:string };
function token(): string|null { try { const raw=localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token"); const value=raw?JSON.parse(raw):null; return typeof value?.access_token==="string"?value.access_token:null; } catch { return null; } }
export default function SavedOpportunitiesClient() {
 const [items,setItems]=useState<SavedItem[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState("");
 const load=useCallback(async()=>{setLoading(true);setError("");try{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,access=token();
  if(!url||!key)throw new Error("Saved opportunities are not configured for this deployment.");
  if(!access)throw new Error("Sign in to view saved opportunities.");
  const response=await fetch(`${url.replace(/\/$/,"")}/rest/v1/candidate_saved_opportunities?select=id,match_ref,opportunity_snapshot,created_at&order=created_at.desc`,{headers:{apikey:key,Authorization:`Bearer ${access}`},cache:"no-store"});
  const body=await response.json().catch(()=>[]);
  if(!response.ok)throw new Error(body?.message||`Could not load saved items (${response.status}).`);
  setItems(Array.isArray(body)?body:[]);
 }catch(e){setError(e instanceof Error?e.message:"Could not load saved opportunities.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 async function remove(id:string){const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,access=token();if(!url||!key||!access){setError("Sign in again before removing a saved item.");return;}
 const response=await fetch(`${url.replace(/\/$/,"")}/rest/v1/candidate_saved_opportunities?id=eq.${encodeURIComponent(id)}`,{method:"DELETE",headers:{apikey:key,Authorization:`Bearer ${access}`}});
 if(!response.ok){setError("The saved item could not be removed. Please retry.");return;}setItems(current=>current.filter(item=>item.id!==id));}
 return <main className="mx-auto max-w-5xl space-y-5 px-4 py-10">
  <header className="rounded-3xl border border-slate-200 bg-white p-7"><p className="text-xs font-bold uppercase tracking-widest text-slate-500">Kingsmen Candidate Workspace</p><h1 className="mt-2 text-3xl font-black text-slate-950">Saved opportunities</h1><p className="mt-3 text-sm leading-6 text-slate-600">Saved items are private to your signed-in account. Saving does not submit an application or confirm an opportunity remains open.</p><button onClick={()=>void load()} disabled={loading} className="mt-5 rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{loading?"Loading…":"Refresh saved items"}</button></header>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
  {!loading&&!error&&items.length===0&&<p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">No saved opportunities yet. Save an item from your verified matches.</p>}
  <section className="grid gap-4 md:grid-cols-2">{items.map(item=>{const s=item.opportunity_snapshot||{};return <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-bold text-slate-950">{s.title||item.match_ref}</h2>{s.provider&&<p className="mt-1 text-sm text-slate-600">{s.provider}</p>}{s.recommendation_summary&&<p className="mt-3 text-sm leading-6 text-slate-700">{s.recommendation_summary}</p>}<p className="mt-3 text-xs text-slate-500">Saved {new Date(item.created_at).toLocaleString()}</p><div className="mt-4 flex flex-wrap gap-3">{s.official_link&&/^https:\/\//i.test(s.official_link)&&<a href={s.official_link} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white">Check official source</a>}<button onClick={()=>void remove(item.id)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800">Remove saved item</button></div></article>;})}</section>
  <a href="/candidate/opportunity-matches" className="inline-flex rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800">Return to opportunity matches</a>
 </main>;
}