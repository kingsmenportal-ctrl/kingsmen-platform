import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const origins = new Set(["https://kingsmen-portal-staging.netlify.app", "http://localhost:8888", "http://127.0.0.1:8888"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function allowed(origin:string){return origins.has(origin)||/^https:\/\/[a-z0-9-]+--kingsmen-portal-staging\.netlify\.app$/i.test(origin);}
function reply(status:number,body:Record<string,unknown>,origin:string|null){
 const headers:Record<string,string>={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Pragma":"no-cache","Vary":"Origin"};
 if(origin&&allowed(origin))headers["Access-Control-Allow-Origin"]=origin;
 return new Response(JSON.stringify(body),{status,headers});
}
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin");
 if(origin&&!allowed(origin))return reply(403,{error:"Origin not allowed."},null);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:{...(origin&&allowed(origin)?{"Access-Control-Allow-Origin":origin}:{}),"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Max-Age":"600","Vary":"Origin"}});
 if(req.method!=="GET"&&req.method!=="POST")return reply(405,{error:"Method not allowed."},origin);
 if(!URL||!ANON||!SERVICE)return reply(503,{error:"Candidate message service is not configured."},origin);
 const bearer=/^Bearer\s+(.+)$/i.exec(req.headers.get("Authorization")??"");
 if(!bearer)return reply(401,{error:"Sign in before accessing messages."},origin);
 const auth=createClient(URL,ANON,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:authData,error:authError}=await auth.auth.getUser(bearer[1]);
 if(authError||!authData.user)return reply(401,{error:"Your session is invalid or expired. Sign in again."},origin);
 const service=createClient(URL,SERVICE,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:link,error:linkError}=await service.from("candidate_auth_identity_links").select("candidate_id").eq("supabase_user_id",authData.user.id).eq("link_status","VERIFIED").not("verified_at","is",null).maybeSingle();
 if(linkError){console.error("candidate messages identity lookup failed",linkError.code??"unknown");return reply(503,{error:"Candidate access could not be checked."},origin);}
 if(!link?.candidate_id)return reply(403,{code:"IDENTITY_NOT_VERIFIED",error:"The message inbox requires an authorised verified candidate link. Open identity review if you need help verifying this account."},origin);
 if(req.method==="GET"){
  const {data:messages,error}=await service.from("candidate_messages").select("id,application_id,channel,direction,urgency,subject,body,delivery_status,evidence_ref,created_at,sent_at,read_at").eq("candidate_id",link.candidate_id).order("created_at",{ascending:false}).limit(100);
  if(error){console.error("candidate inbox read failed",error.code??"unknown");return reply(503,{error:"Portal messages could not be loaded."},origin);}
  return reply(200,{ok:true,messages:messages??[],policy:{emailPrimary:true,whatsappUrgentOnly:true,smsBackupOnly:true}},origin);
 }
 let payload:Record<string,unknown>;
 try{payload=await req.json();}catch{return reply(400,{error:"Request body must be valid JSON."},origin);}
 if(payload.action!=="mark_read")return reply(400,{error:"Supported action is mark_read."},origin);
 const id=typeof payload.message_id==="string"?payload.message_id:"";
 if(!UUID.test(id))return reply(400,{error:"Message reference is invalid."},origin);
 const {data,error:messageError}=await service.from("candidate_messages").update({read_at:new Date().toISOString(),delivery_status:"READ"}).eq("id",id).eq("candidate_id",link.candidate_id).in("direction",["OUTBOUND","SYSTEM"]).in("delivery_status",["SENT","DELIVERED","READ"]).select("id,read_at,delivery_status").maybeSingle();
 if(messageError){console.error("candidate inbox mark-read failed",messageError.code??"unknown");return reply(503,{error:"The message read status could not be saved."},origin);}
 if(!data)return reply(404,{error:"That message is not available to this account or is not yet delivered."},origin);
 return reply(200,{ok:true,message:data},origin);
});