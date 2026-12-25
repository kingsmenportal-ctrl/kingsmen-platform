"use client";
import { useCallback, useEffect, useState } from "react";

const MAX_BYTES = 10 * 1024 * 1024;
const MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const DOCUMENT_TYPES = [
  ["CV","CV / résumé"],["ID_DOCUMENT","Identity document"],["MATRIC_CERTIFICATE","Matric certificate"],
  ["ACADEMIC_RECORD","Academic record / results"],["PROOF_OF_ADDRESS","Proof of address"],
  ["BANK_LETTER","Bank letter"],["PARENT_GUARDIAN_ID","Parent / guardian ID"],["PAYSLIP","Payslip"],
  ["AFFIDAVIT","Affidavit"],["APPLICATION_PROOF","Application proof"],["NSFAS_DOCUMENT","NSFAS document"],["OTHER","Other"]
] as const;
type DocumentRecord = {
  id:string; documentType?:string; document_type?:string; filename?:string; original_filename?:string;
  mimeType?:string; mime_type?:string; sizeBytes?:number; size_bytes?:number; status:string;
  checksumRecorded?:boolean; sha256_hex?:string; uploadedAt?:string|null; uploaded_at?:string|null;
  application_id?:string|null; preparation_item_id?:string|null;
};
type DocResponse = { ok?:boolean; ready?:boolean; error?:string; detail?:string; status?:string; code?:string;
  documents?:DocumentRecord[]; document?:DocumentRecord; signedUploadUrl?:string; signedUploadToken?:string;
  signed_download_url?:string; signedReadUrl?:string; message?:string; documentId?:string };
function token():string|null {
  try { const raw=localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token"); const parsed=raw?JSON.parse(raw):null; return typeof parsed?.access_token==="string"?parsed.access_token:null; }
  catch { return null; }
}
export default function CandidateDocumentsPage() {
  const [items,setItems]=useState<DocumentRecord[]>([]);
  const [documentType,setDocumentType]=useState("CV");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [pendingFinalize,setPendingFinalize]=useState<string|null>(null);

  const config=()=>({url:process.env.NEXT_PUBLIC_SUPABASE_URL,key:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,access:token()});
  const call=useCallback(async(action:string,payload:Record<string,unknown>={})=>{
    const {url,key,access}=config();
    if(!url||!key)throw new Error("The private Document Vault is not configured for this deployment.");
    if(!access)throw new Error("Sign in to access your private documents.");
    const response=await fetch(url.replace(/\/+$/,"")+"/functions/v1/candidate-private-documents",{
      method:"POST",headers:{apikey:key,Authorization:"Bearer "+access,"Content-Type":"application/json"},
      body:JSON.stringify({action,...payload}),cache:"no-store"
    });
    const body:DocResponse=await response.json().catch(()=>({}));
    if(!response.ok||body.ok===false||body.ready===false)throw new Error(body.detail||body.error||body.code||"Document request failed ("+response.status+").");
    return body;
  },[]);
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const {url,key,access}=config();
      if(!url||!key)throw new Error("The private Document Vault is not configured for this deployment.");
      if(!access)throw new Error("Sign in to access your private documents.");
      const response=await fetch(url.replace(/\/+$/,"")+"/functions/v1/candidate-private-documents",{
        method:"GET",headers:{apikey:key,Authorization:"Bearer "+access},cache:"no-store"
      });
      const body:DocResponse=await response.json().catch(()=>({}));
      if(!response.ok||body.ok!==true)throw new Error(body.detail||body.error||body.status||"Could not load private documents ("+response.status+").");
      setItems(Array.isArray(body.documents)?body.documents:[]);
    }catch(e){setError(e instanceof Error?e.message:"Could not load private documents.");}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{void load();},[load]);

  async function finalize(documentId:string){
    setBusy(true);setError("");setNotice("");
    try{
      const body=await call("finalize-upload",{documentId});
      setPendingFinalize(null);
      setNotice("Upload verified against its actual file signature and recorded. Review status remains: "+(body.status||"uploaded")+".");
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not finalize upload.");setPendingFinalize(documentId);}
    finally{setBusy(false);}
  }
  async function upload(event:React.ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];event.target.value="";
    if(!file)return;
    setBusy(true);setError("");setNotice("");setPendingFinalize(null);
    try{
      if(file.size<1||file.size>MAX_BYTES)throw new Error("Choose a non-empty PDF, JPEG or PNG file no larger than 10 MiB.");
      if(!MIME_TYPES.includes(file.type))throw new Error("Only PDF, JPEG and PNG documents are accepted.");
      const ext=file.name.split(".").pop()?.toLowerCase()||"";
      if((file.type==="application/pdf"&&ext!=="pdf")||(file.type==="image/jpeg"&&!["jpg","jpeg"].includes(ext))||(file.type==="image/png"&&ext!=="png"))throw new Error("The file extension must match its document type.");
      const init=await call("create_upload",{document_type_code:documentType,filename:file.name,mime_type:file.type,size_bytes:file.size,evidence_purpose:"CANDIDATE_DOCUMENT"});
      const docId=init.document?.id||init.documentId;
      if(!docId||!init.signedUploadUrl)throw new Error("Kingsmen did not return a secure upload capability.");
      const {key}=config();
      const uploaded=await fetch(init.signedUploadUrl,{method:"POST",headers:{"Content-Type":file.type,"x-upsert":"false",...(key?{apikey:key}:{})},body:file});
      if(!uploaded.ok){
        const detail=await uploaded.json().catch(()=>({}));
        throw new Error(detail.message||"The private file transfer failed ("+uploaded.status+").");
      }
      setPendingFinalize(docId);
      await finalize(docId);
    }catch(e){setError(e instanceof Error?e.message:"Private document upload failed.");}
    finally{setBusy(false);}
  }
  async function openPrivate(item:DocumentRecord){
    const tab=window.open("about:blank","_blank");
    if(tab)tab.opener=null;
    setError("");setNotice("");
    try{
      if(!tab)throw new Error("Allow pop-ups for Kingsmen to open a temporary private document link.");
      const id=item.id;
      const body=await call("create_download_url",{documentId:id});
      const signed=body.signed_download_url||body.signedReadUrl;
      if(!signed)throw new Error("The document service did not return a temporary private link.");
      tab.location.href=signed;
    }catch(e){if(tab)tab.close();setError(e instanceof Error?e.message:"Could not open the private document.");}
  }

  return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
    <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
      <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Kingsmen · Private Document Vault</p>
      <h1 className="mt-2 text-3xl font-black">Your application documents</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">Files are bound to your verified Kingsmen candidate identity. The server checks file signatures, records a SHA-256 digest and audit evidence, and issues short-lived private read links. Upload does not mean the document is verified.</p>
    </header>
    {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
    {notice&&<p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">{notice}</p>}
    <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-[1fr_2fr]">
      <label className="grid gap-2 text-sm font-semibold">Document type<select value={documentType} onChange={e=>setDocumentType(e.target.value)} disabled={busy} className="rounded-xl border border-slate-300 px-3 py-3">{DOCUMENT_TYPES.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label className="grid gap-2 text-sm font-semibold">Select a supporting file<input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={busy} onChange={upload} className="block w-full rounded-xl border border-slate-300 p-3 text-sm"/></label>
      <p className="text-xs leading-5 text-slate-500 sm:col-span-2">Maximum size: 10 MiB. Accepted formats: PDF, JPEG and PNG. Identity and active-consent gates are enforced by the server. Candidates cannot mark documents verified or delete evidence records.</p>
    </section>
    {pendingFinalize&&<section className="rounded-xl border border-amber-300 bg-amber-50 p-4"><p className="text-sm text-amber-950">A file transfer completed but final verification needs retrying. Kingsmen will retain its pending record.</p><button type="button" onClick={()=>void finalize(pendingFinalize)} disabled={busy} className="mt-3 rounded-lg bg-amber-200 px-4 py-2 text-sm font-bold text-amber-950 disabled:opacity-50">Retry file verification</button></section>}
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold">Stored evidence</h2><button type="button" onClick={()=>void load()} disabled={loading||busy} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">{loading?"Loading…":"Refresh"}</button></div>
      {!loading&&items.length===0&&!error&&<p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No document records are available for this verified candidate account yet.</p>}
      {items.map(item=><article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><h3 className="break-all font-bold">{item.filename||item.original_filename||"Untitled document"}</h3><p className="mt-1 text-sm text-slate-600">{DOCUMENT_TYPES.find(x=>x[0]===(item.documentType||item.document_type))?.[1]||item.documentType||item.document_type||"Supporting document"} · {((item.sizeBytes??item.size_bytes??0)/1024/1024).toFixed(2)} MiB</p><p className="mt-2 text-xs font-bold uppercase text-slate-700">Status: {item.status.replaceAll("_"," ")}</p><p className="mt-1 text-xs text-slate-500">SHA-256: {item.sha256_hex||"Recorded after successful verification"}</p>{item.uploadedAt||item.uploaded_at?<p className="mt-1 text-xs text-slate-500">Uploaded: {new Date(item.uploadedAt||item.uploaded_at!).toLocaleString()}</p>:null}</div><div className="flex gap-2"><button type="button" onClick={()=>void openPrivate(item)} disabled={!["UPLOADED_CANDIDATE_REPORTED","UNDER_REVIEW","VERIFIED","REJECTED"].includes(item.status)} className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Open privately</button>{item.status==="UPLOAD_PENDING"&&<button type="button" onClick={()=>void finalize(item.id)} disabled={busy} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Finalize upload</button>}</div></div>
        {item.status==="VERIFIED"&&<p className="mt-3 text-xs text-slate-600">Kingsmen review records mark this document verified.</p>}
        {item.status==="REJECTED"&&<p className="mt-3 text-xs text-slate-600">Review details are available to authorised reviewers. Contact Kingsmen support for clarification.</p>}
      </article>)}
    </section>
  </main>;
}