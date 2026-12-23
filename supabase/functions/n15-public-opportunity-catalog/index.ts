import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const DEFAULT_ORIGINS = new Set([
  "https://kingsmen-portal-staging.netlify.app",
  "http://localhost:8888",
  "http://127.0.0.1:8888"
]);
function isAllowedOrigin(origin: string): boolean {
  if (DEFAULT_ORIGINS.has(origin)) return true;
  const configured = (Deno.env.get("KINGSMEN_PORTAL_ORIGINS") ?? "")
    .split(",").map((value) => value.trim()).filter(Boolean);
  if (configured.includes(origin)) return true;
  return /^https:\/\/[a-z0-9-]+--kingsmen-portal-staging\.netlify\.app$/i.test(origin);
}
function headers(origin: string | null): Record<string, string> {
  const value: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Max-Age": "600",
    "Cache-Control": "no-store, max-age=0",
    "Pragma": "no-cache",
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8"
  };
  if (origin && isAllowedOrigin(origin)) value["Access-Control-Allow-Origin"] = origin;
  return value;
}
function json(body: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(body), { status, headers: headers(origin) });
}
const pathwayMap: Record<string, string> = {
  UNIVERSITY: "HIGHER_EDUCATION", BURSARY: "HIGHER_EDUCATION", CAO: "HIGHER_EDUCATION", TVET: "TVET",
  SETA: "SETA_LEARNERSHIPS", LEARNERSHIP: "SETA_LEARNERSHIPS", SETA_LEARNERSHIP: "SETA_LEARNERSHIPS",
  INTERNSHIP: "INTERNSHIPS", APPRENTICESHIP: "APPRENTICESHIPS",
  EMPLOYER: "EMPLOYMENT", EMPLOYMENT: "EMPLOYMENT"
};
function hasEvidence(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === "string" && item.startsWith("https://"));
}
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (origin && !isAllowedOrigin(origin)) return json({ status: "FORBIDDEN", reason: "ORIGIN_NOT_ALLOWED" }, 403, null);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(origin) });
  if (req.method !== "GET") return json({ status: "METHOD_NOT_ALLOWED" }, 405, origin);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ status: "UNAUTHENTICATED", message: "Sign in to browse verified Kingsmen opportunities." }, 401, origin);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ status: "CONFIGURATION_ERROR" }, 500, origin);

  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: user, error: authError } = await auth.auth.getUser(token);
  if (authError || !user.user) return json({ status: "UNAUTHENTICATED", message: "Your session is invalid or expired. Sign in again." }, 401, origin);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const now = new Date();
  const nowIso = now.toISOString();
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { data: programmes, error: programmesError } = await admin
    .from("opportunity_programmes")
    .select("programme_ref,provider_ref,programme_name,sector,location_text,opening_status,source_confidence,candidate_facing_safe,exact_link,evidence_refs")
    .eq("opening_status", "OPEN")
    .eq("source_confidence", "OFFICIAL_VERIFIED")
    .eq("candidate_facing_safe", true)
    .order("programme_name", { ascending: true })
    .limit(100);
  if (programmesError) {
    console.error("public opportunity catalog programme query failed", programmesError.code ?? "unknown");
    return json({ status: "DATABASE_ERROR", message: "The verified opportunity list is temporarily unavailable." }, 503, origin);
  }

  const opportunities: Record<string, unknown>[] = [];
  for (const programme of programmes ?? []) {
    if (!programme.programme_ref || !programme.provider_ref ||
        typeof programme.exact_link !== "string" || !programme.exact_link.startsWith("https://") ||
        !hasEvidence(programme.evidence_refs)) continue;

    const { data: provider, error: providerError } = await admin
      .from("opportunity_providers")
      .select("provider_ref,provider_name,source_confidence,safe_to_recommend,accreditation_status,evidence_refs")
      .eq("provider_ref", programme.provider_ref)
      .maybeSingle();
    if (providerError || !provider || provider.source_confidence !== "OFFICIAL_VERIFIED" ||
        provider.safe_to_recommend !== true || provider.accreditation_status === "REJECTED" ||
        !hasEvidence(provider.evidence_refs)) continue;

    const { data: observations, error: observationError } = await admin
      .from("external_source_observations")
      .select("observation_ref,source_url,source_title,last_checked_at,stale_after,evidence_refs")
      .eq("source_url", programme.exact_link)
      .eq("observation_status", "VERIFIED")
      .eq("source_confidence", "OFFICIAL_VERIFIED")
      .gte("last_checked_at", cutoff)
      .gt("stale_after", nowIso)
      .order("last_checked_at", { ascending: false })
      .limit(1);
    if (observationError || !observations?.length || !hasEvidence(observations[0].evidence_refs)) continue;

    const { data: deadlines, error: deadlineError } = await admin
      .from("opportunity_deadlines")
      .select("deadline_ref,deadline_type,opens_at,closes_at,deadline_status,source_confidence,timezone,evidence_refs")
      .eq("programme_ref", programme.programme_ref)
      .eq("provider_ref", programme.provider_ref)
      .eq("deadline_status", "CONFIRMED")
      .eq("source_confidence", "OFFICIAL_VERIFIED")
      .gt("closes_at", nowIso)
      .order("closes_at", { ascending: true })
      .limit(1);
    if (deadlineError || !deadlines?.length || !hasEvidence(deadlines[0].evidence_refs)) continue;

    const { data: rules, error: rulesError } = await admin
      .from("opportunity_eligibility_rules")
      .select("rule_ref,rule_type,rule_text,source_confidence,evidence_refs")
      .eq("programme_ref", programme.programme_ref)
      .eq("provider_ref", programme.provider_ref)
      .eq("review_required", false)
      .eq("source_confidence", "OFFICIAL_VERIFIED")
      .order("created_at", { ascending: true });
    const safeRules = (rules ?? []).filter((rule) => typeof rule.rule_text === "string" && rule.rule_text.trim() &&
      hasEvidence(rule.evidence_refs));
    if (rulesError || safeRules.length === 0) continue;

    const deadline = deadlines[0];
    const source = observations[0];
    const links = [...new Set([...(programme.evidence_refs ?? []), ...(provider.evidence_refs ?? [])])]
      .filter((item: unknown): item is string => typeof item === "string" && item.startsWith("https://"));
    const applicationRule = safeRules.find((rule) => ["APPLICATION_ROUTE", "APPLICATION_REQUIREMENT"].includes(rule.rule_type));
    opportunities.push({
      programme_ref: programme.programme_ref,
      title: programme.programme_name,
      provider: provider.provider_name,
      sector: programme.sector,
      pathway: pathwayMap[programme.sector] ?? "EMPLOYMENT",
      location: programme.location_text ?? null,
      official_source_url: programme.exact_link,
      source_checked_at: source.last_checked_at,
      source_evidence: source.evidence_refs,
      supporting_links: links,
      application_guidance: applicationRule?.rule_text ?? "Follow the application instructions in the official advert.",
      deadline: {
        closes_at: deadline.closes_at,
        timezone: deadline.timezone ?? "Africa/Johannesburg",
        date_only: String(deadline.deadline_type ?? "").includes("DATE_ONLY"),
        evidence: deadline.evidence_refs
      },
      eligibility_rules: safeRules.map((rule) => ({
        type: rule.rule_type,
        text: rule.rule_text,
        evidence: rule.evidence_refs
      })),
      safety: {
        public_listing_not_personalised: true,
        eligibility_not_decided: true,
        provider_submission_not_sent: true,
        official_evidence_is_fresh: true
      }
    });
  }

  return json({
    status: "OK",
    count: opportunities.length,
    opportunities,
    source_checked_at: nowIso,
    freshness_window_hours: 24,
    safety: {
      authenticated_browsing_required: true,
      only_open_candidate_safe_records: true,
      confirmed_future_deadline_required: true,
      fresh_verified_official_source_required: true,
      reviewed_eligibility_rules_required: true,
      no_personalised_match_claim: true,
      no_application_submission: true
    },
    empty_reason: opportunities.length ? null :
      "No public opportunity currently passes the source, deadline, eligibility and freshness checks. This is not proof that no opportunities exist."
  }, 200, origin);
});
