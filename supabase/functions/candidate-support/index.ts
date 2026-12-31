import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const origins = new Set(["https://kingsmen-portal-staging.netlify.app", "http://localhost:8888", "http://127.0.0.1:8888"]);
const CATEGORIES = new Set(["ACCOUNT_ACCESS","APPLICATION","DOCUMENTS","FINANCE_PAYMENT","REFUND","DEADLINE_RISK","IDENTITY_REVIEW","SOURCE_UNCERTAINTY","TECHNICAL_BUG","OTHER"]);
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
 if(!URL||!ANON||!SERVICE)return reply(503,{error:"Candidate support service is not configured."},origin);
 const bearer=/^Bearer\s+(.+)$/i.exec(req.headers.get("Authorization")??"");
 if(!bearer)return reply(401,{error:"Sign in before accessing support tickets."},origin);
 const auth=createClient(URL,ANON,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:authData,error:authError}=await auth.auth.getUser(bearer[1]);
 if(authError||!authData.user)return reply(401,{error:"Your session is invalid or expired. Sign in again."},origin);
 const service=createClient(URL,SERVICE,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:link,error:linkError}=await service.from("candidate_auth_identity_links").select("candidate_id").eq("supabase_user_id",authData.user.id).eq("link_status","VERIFIED").not("verified_at","is",null).maybeSingle();
 if(linkError){console.error("candidate support identity lookup failed",linkError.code??"unknown");return reply(503,{error:"Candidate access could not be checked."},origin);}
 if(!link?.candidate_id)return reply(403,{code:"IDENTITY_NOT_VERIFIED",error:"Private support tickets require an authorised verified candidate link. You can request identity review first."},origin);
 if(req.method==="GET"){
  const {data:tickets,error}=await service.from("candidate_support_tickets").select("id,ticket_ref,application_id,category,priority,status,title,description,evidence_ref,created_at,updated_at,closed_at").eq("candidate_id",link.candidate_id).order("created_at",{ascending:false}).limit(100);
  if(error){console.error("candidate support ticket read failed",error.code??"unknown");return reply(503,{error:"Support history could not be loaded."},origin);}
  return reply(200,{ok:true,tickets:tickets??[]},origin);
 }
 let payload:Record<string,unknown>;
 try{payload=await req.json();}catch{return reply(400,{error:"Request body must be valid JSON."},origin);}
 const title=typeof payload.title==="string"?payload.title.trim():"";
 const description=typeof payload.description==="string"?payload.description.trim():"";
 const category=typeof payload.category==="string"?payload.category:"";
 const appValue=payload.application_id;
 if(!CATEGORIES.has(category))return reply(400,{error:"Choose a supported support category."},origin);
 if(title.length<4||title.length>160)return reply(400,{error:"Ticket title must be 4–160 characters."},origin);
 if(description.length<10||description.length>4000)return reply(400,{error:"Describe the issue in 10–4,000 characters."},origin);
 let applicationId:string|null=null;
 if(appValue!==undefined&&appValue!==null&&appValue!==""){
  if(typeof appValue!=="string"||!UUID.test(appValue))return reply(400,{error:"Application reference is invalid."},origin);
  const {data:app,error:appError}=await service.from("applications").select("id").eq("id",appValue).eq("candidate_id",link.candidate_id).maybeSingle();
  if(appError){console.error("support application ownership lookup failed",appError.code??"unknown");return reply(503,{error:"Application ownership could not be checked."},origin);}
  if(!app)return reply(404,{error:"That application was not found for your candidate account."},origin);
  applicationId=app.id;
 }
 const priority=category==="DEADLINE_RISK"||category==="FINANCE_PAYMENT"||category==="REFUND"?"HIGH":"NORMAL";
 const id=crypto.randomUUID();
 const ticketRef="KMS-SUP-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+id.slice(0,8).toUpperCase();
 const {data:ticket,error}=await service.from("candidate_support_tickets").insert({ticket_ref:ticketRef,candidate_id:link.candidate_id,application_id:applicationId,category,priority,title,description,status:"OPEN"}).select("id,ticket_ref,application_id,category,priority,status,title,description,created_at,updated_at").single();
 if(error||!ticket){console.error("candidate support ticket insert failed",error?.code??"unknown");return reply(503,{error:"The support ticket could not be recorded. No success is claimed."},origin);}
 return reply(201,{ok:true,ticket,message:"Support request recorded in Kingsmen. An OPEN ticket is not confirmation that a provider has changed an application."},origin);
});