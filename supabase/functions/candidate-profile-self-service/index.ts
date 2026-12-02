import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://kingsmen-portal-staging.netlify.app",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}
const MAX_BODY_BYTES = 32 * 1024;
const ALLOWED_GRADES = new Set(["Below Grade 9", "Grade 9", "Grade 10", "Grade 11", "Grade 12", "N1", "N2", "N3", "N4", "N5", "N6", "Certificate", "Diploma", "Degree", "Postgraduate", "Other", "Not specified"]);
function cleanText(value: unknown, max: number): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new Error("INVALID_PROFILE_FIELD");
  const clean = value.trim();
  if (clean.length > max) throw new Error("PROFILE_FIELD_TOO_LONG");
  return clean || null;
}
function cleanObject(value: unknown, maxBytes: number): Record<string, unknown> {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_PROFILE_OBJECT");
  const object = value as Record<string, unknown>;
  if (new TextEncoder().encode(JSON.stringify(object)).length > maxBytes) throw new Error("PROFILE_OBJECT_TOO_LARGE");
  return object;
}
Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "GET" && request.method !== "PUT") return json({ status: "METHOD_NOT_ALLOWED" }, 405);
  const authorization = request.headers.get("authorization") ?? "";
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) return json({ status: "UNAUTHENTICATED" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ status: "CONFIGURATION_ERROR" }, 500);

  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await auth.auth.getUser(tokenMatch[1]);
  if (authError || !userData.user) return json({ status: "UNAUTHENTICATED" }, 401);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: identity, error: identityError } = await admin.from("candidate_auth_identity_links")
    .select("candidate_id,link_status").eq("supabase_user_id", userData.user.id).maybeSingle();
  if (identityError) return json({ status: "IDENTITY_LOOKUP_FAILED" }, 500);
  if (!identity || identity.link_status !== "VERIFIED") {
    return json({ status: "IDENTITY_REVIEW_REQUIRED", message: "Your account must be linked to a verified Kingsmen candidate record before profile data can be accessed." }, 403);
  }

  const candidateId = identity.candidate_id as string;
  if (request.method === "GET") {
    const [{ data: candidate, error: candidateError }, { data: profile, error: profileError }] = await Promise.all([
      admin.from("candidates").select("id,public_ref,email,phone,display_name,current_state,active_package_code").eq("id", candidateId).maybeSingle(),
      admin.from("candidate_profiles").select("candidate_id,date_of_birth,province,city,highest_grade,qualification_summary,work_summary,profile_confidence,source_evidence,reviewed_by_operator,reviewed_at,updated_at").eq("candidate_id", candidateId).maybeSingle()
    ]);
    if (candidateError || profileError) return json({ status: "PROFILE_READ_FAILED" }, 500);
    if (!candidate) return json({ status: "CANDIDATE_RECORD_NOT_FOUND" }, 404);
    return json({ status: "OK", candidate, profile: profile ?? null, safety: { verified_identity_required: true, id_number_not_returned: true } });
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (!Number.isSafeInteger(declaredLength) || declaredLength < 0 || declaredLength > MAX_BODY_BYTES) return json({ status: "REQUEST_TOO_LARGE" }, 413);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) return json({ status: "JSON_REQUIRED" }, 415);
  let raw: string;
  try {
    raw = await request.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return json({ status: "REQUEST_TOO_LARGE" }, 413);
  } catch { return json({ status: "INVALID_BODY" }, 400); }
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ status: "INVALID_BODY" }, 400);
    body = parsed as Record<string, unknown>;
  } catch { return json({ status: "INVALID_JSON" }, 400); }
  const allowed = new Set(["province", "city", "highest_grade", "qualification_summary", "work_summary"]);
  if (Object.keys(body).some(key => !allowed.has(key))) return json({ status: "FIELD_NOT_EDITABLE", message: "Only location, education summary and work summary fields may be edited here." }, 400);

  let province: string | null, city: string | null, highestGrade: string | null;
  let qualification: Record<string, unknown>, work: Record<string, unknown>;
  try {
    province = cleanText(body.province, 80);
    city = cleanText(body.city, 100);
    highestGrade = cleanText(body.highest_grade, 40);
    if (highestGrade && !ALLOWED_GRADES.has(highestGrade)) return json({ status: "INVALID_HIGHEST_GRADE" }, 400);
    qualification = cleanObject(body.qualification_summary, 8 * 1024);
    work = cleanObject(body.work_summary, 8 * 1024);
  } catch (error) {
    return json({ status: error instanceof Error ? error.message : "INVALID_PROFILE" }, 400);
  }

  const { data: existing, error: existingError } = await admin.from("candidate_profiles")
    .select("province,city,highest_grade,qualification_summary,work_summary,profile_confidence,source_evidence,reviewed_by_operator,reviewed_at,date_of_birth,id_number_hash")
    .eq("candidate_id", candidateId).maybeSingle();
  if (existingError) return json({ status: "PROFILE_READ_FAILED" }, 500);
  const updates: Record<string, unknown> = {
    candidate_id: candidateId,
    province: Object.hasOwn(body, "province") ? province : existing?.province ?? null,
    city: Object.hasOwn(body, "city") ? city : existing?.city ?? null,
    highest_grade: Object.hasOwn(body, "highest_grade") ? highestGrade : existing?.highest_grade ?? null,
    qualification_summary: Object.hasOwn(body, "qualification_summary") ? qualification : existing?.qualification_summary ?? {},
    work_summary: Object.hasOwn(body, "work_summary") ? work : existing?.work_summary ?? {},
    profile_confidence: existing?.profile_confidence ?? "LOW",
    source_evidence: existing?.source_evidence ?? [],
    reviewed_by_operator: existing?.reviewed_by_operator ?? false,
    reviewed_at: existing?.reviewed_at ?? null,
    date_of_birth: existing?.date_of_birth ?? null,
    id_number_hash: existing?.id_number_hash ?? null,
    updated_at: new Date().toISOString()
  };
  const { data: saved, error: saveError } = await admin.from("candidate_profiles")
    .upsert(updates, { onConflict: "candidate_id" })
    .select("candidate_id,province,city,highest_grade,qualification_summary,work_summary,profile_confidence,reviewed_by_operator,reviewed_at,updated_at")
    .single();
  if (saveError || !saved) return json({ status: "PROFILE_SAVE_FAILED" }, 500);
  return json({ status: "SAVED", profile: saved, safety: { candidate_scope_from_verified_identity: true, sensitive_identity_fields_unchanged: true, profile_not_operator_verified: !saved.reviewed_by_operator } });
});
