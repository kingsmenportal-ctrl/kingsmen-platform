"use client";
import {useEffect,useState} from "react";

const PLANS=[
 {code:"FOUNDATIONAL_ACCORD",name:"Foundational Accord",price:16999,priority:5,capacity:"4 concurrent managed routes",detail:"Core application preparation, document readiness, source checks and standard support."},
 {code:"COLLEGIATE_ORDINANCE",name:"Collegiate Ordinance",price:29999,priority:10,capacity:"8 concurrent managed routes",detail:"Stronger monitoring, education matching and more intensive application preparation."},
 {code:"CHANCELLORS_WRIT",name:"Chancellor's Writ",price:39999,priority:15,capacity:"10 concurrent managed routes",detail:"Priority handling, deeper review and coordinated fallback strategy."},
 {code:"REGENCY_MANDATE",name:"Regency Mandate",price:46999,priority:15,capacity:"12 concurrent managed routes",detail:"Highest service intensity, monitoring and escalation priority."},
 {code:"ARTISAN_CHARTER",name:"Artisan Charter",price:14999,priority:5,capacity:"3 concurrent managed routes",detail:"Work and skills pathway support, CV readiness and streamlined preparation."},
 {code:"GUILDMASTERS_CHARTER",name:"Guildmaster's Charter",price:19999,priority:8,capacity:"5 concurrent managed routes",detail:"Advanced work/skills matching, CV focus and stronger monitoring."},
 {code:"CV_REVAMP",name:"CV Revamp",price:4999,priority:null,capacity:"Standalone CV service",detail:"15 CV versions and 15 matching motivation letters; target 3 business days after complete intake."}
] as const;
type PayFastStatus={module?:string;environment?:string;configuration?:string;missingKeys?:string[];livePaymentsEnabled?:boolean;productionReady?:boolean;realTransactionProven?:boolean};
function accessToken():string|null{try{const raw=localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token");const v=raw?JSON.parse(raw):null;return typeof v?.access_token==="string"?v.access_token:null;}catch{return null;}}
function money(cents:number){return "R"+(cents/100).toFixed(2);}
export default function CandidateFinancePage(){
 const [status,setStatus]=useState<PayFastStatus|null>(null);
 const [checking,setChecking]=useState(true);
 const [busy,setBusy]=useState<string|null>(null);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 useEffect(()=>{void(async()=>{try{const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;if(!url||!key)throw new Error("Payment service is not configured in this deployment.");const r=await fetch(url.replace(/\/+$/,"")+"/functions/v1/payfast-sandbox",{headers:{apikey:key},cache:"no-store"});const body=await r.json().catch(()=>({}));setStatus(body as PayFastStatus);if(!r.ok&&body.configuration!=="missing_required_secrets")setError("PayFast environment health could not be confirmed.");}catch(e){setError(e instanceof Error?e.message:"Could not check payment environment.");}finally{setChecking(false);}})();},[]);
 async function checkout(planCode:string){
  setBusy(planCode);setError("");setNotice("");
  try{
   const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,t=accessToken();
   if(!url||!key)throw new Error("Payment service is not configured.");
   if(!t)throw new Error("Sign in with your Kingsmen account before checkout.");
   const idem=crypto.randomUUID();
   const response=await fetch(url.replace(/\/+$/,"")+"/functions/v1/payfast-sandbox",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+t,"Content-Type":"application/json","idempotency-key":idem},body:JSON.stringify({planCode:planCode,idempotencyKey:idem}),cache:"no-store"});
   const body=await response.json().catch(()=>({}));
   if(!response.ok||!body.intent||typeof body.intent.paymentUrl!=="string"||!body.intent.fields)throw new Error(body.error||"Hosted checkout could not be created ("+response.status+").");
   setNotice("Secure checkout is ready. Kingsmen will confirm payment only after a valid server-to-server PayFast notification.");
   const form=document.createElement("form");form.method="POST";form.action=body.intent.paymentUrl;form.style.display="none";
   for(const [name,value] of Object.entries(body.intent.fields as Record<string,unknown>)){if(typeof value!=="string")continue;const input=document.createElement("input");input.type="hidden";input.name=name;input.value=value;form.appendChild(input);}
   document.body.appendChild(form);form.submit();
  }catch(e){setError(e instanceof Error?e.message:"Could not start secure checkout.");setBusy(null);}
 }
 const paymentSafe=status?.livePaymentsEnabled===false&&status?.productionReady===false;
 return <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
  <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8"><p className="text-xs font-bold uppercase tracking-widest text-amber-300">Kingsmen · Finance and service orders</p><h1 className="mt-2 text-3xl font-black">Plans, checkout and payment evidence</h1><p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">All six pathways, source safety and core discovery remain available on every plan. Packages change managed-service volume and intensity; payment never guarantees admission, funding, employment or placement.</p><div className="mt-5 flex flex-wrap gap-2"><span className="rounded-full border border-slate-600 px-3 py-1 text-xs">Currency: ZAR</span><span className="rounded-full border border-slate-600 px-3 py-1 text-xs">CAO choices count under one parent application</span><span className="rounded-full border border-slate-600 px-3 py-1 text-xs">Payment status: server verified only</span></div></header>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
  {notice&&<p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">{notice}</p>}
  <section className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">PayFast environment health</h2><p className="mt-1 text-sm text-slate-600">Environment readiness is separate from real-transaction proof and production approval.</p></div><span className={"rounded-full px-3 py-1 text-xs font-bold "+(status?.configuration==="configured"?"bg-amber-100 text-amber-900":"bg-slate-100 text-slate-800")}>{checking?"Checking…":status?.configuration==="configured"?"Configured":"Not yet configured"}</span></div>
   {status?.missingKeys&&status.missingKeys.length>0&&<p className="mt-3 text-sm text-amber-900">Missing configuration names: {status.missingKeys.join(", ")}. No secret values are displayed.</p>}
   <p className="mt-3 text-xs leading-5 text-slate-500">Live payments enabled: {String(status?.livePaymentsEnabled??"unverified")} · Real transaction proven: {String(status?.realTransactionProven??"unverified")} · Production ready: {String(status?.productionReady??"unverified")}</p>
  </section>
  <section><div className="mb-4"><h2 className="text-xl font-bold">Choose a service plan</h2><p className="mt-1 text-sm text-slate-600">Prices below follow Kingsmen’s canonical product catalogue. The checkout service independently verifies the active database plan, amount and currency before creating an order.</p></div>
   <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
    <article className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5"><h3 className="text-lg font-bold">Free Destiny Map</h3><p className="mt-2 text-3xl font-black">R0.00</p><p className="mt-3 flex-1 text-sm leading-6 text-slate-600">Start discovering all six pathways and explore Kingsmen’s core readiness guidance. No paid checkout is needed.</p><a href="/free-destiny-map" className="mt-5 inline-flex justify-center rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold">Open free map</a></article>
    {PLANS.map(plan=><article key={plan.code} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs font-bold uppercase tracking-widest text-slate-500">Kingsmen service plan</p><h3 className="mt-2 text-lg font-bold">{plan.name}</h3><p className="mt-3 text-3xl font-black">{money(plan.price)}</p><p className="mt-1 text-xs text-slate-500">{plan.priority===null?"Standalone service":plan.priority+" priority applications · "+plan.capacity}</p><p className="mt-4 flex-1 text-sm leading-6 text-slate-600">{plan.detail}</p><button type="button" onClick={()=>void checkout(plan.code)} disabled={Boolean(busy)||paymentSafe===false} className="mt-5 inline-flex min-h-11 justify-center rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">{busy===plan.code?"Preparing secure checkout…":"Continue to secure checkout"}</button><p className="mt-2 text-xs leading-5 text-slate-500">Order creation is not payment confirmation. A verified PayFast ITN or authorised finance review must confirm settlement.</p></article>)}
   </div>
  </section>
  <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5"><h2 className="font-bold">Financial control boundaries</h2><p className="mt-2 text-sm leading-6 text-slate-700">The candidate cannot mark an order paid. Returning from the provider is not proof of payment. Refund requests need separate finance review and are not automatically approved. A previous CV Revamp payment may qualify for the canonical +2 managed-route upgrade bonus when paid ownership and an upgrade are verified.</p><div className="mt-4 flex flex-wrap gap-3"><a href="/candidate/applications" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Application tracking</a><a href="/candidate/support" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Payment support</a></div></section>
 </main>;
}