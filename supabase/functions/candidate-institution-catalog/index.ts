import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const TYPES = new Set([
  "UNIVERSITY", "TVET", "PRIVATE_COLLEGE", "SETA", "LEARNERSHIP_PROVIDER",
  "EMPLOYER", "BURSARY_PROVIDER", "GOVERNMENT_AUTHORITY", "QUALITY_AUTHORITY",
  "ACCOMMODATION_PROVIDER", "APPLICATION_PORTAL"
]);

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "apikey, content-type, x-client-info",
      "Vary": "Origin"
    }
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "apikey, content-type, x-client-info", "Access-Control-Max-Age": "600", "Vary": "Origin" } });
  if (request.method !== "GET") return json(405, { ok: false, error: "Method not allowed." });
  if (!URL || !SERVICE) return json(503, {
    ok: false, code: "CATALOGUE_NOT_CONFIGURED",
    error: "The Kingsmen verified provider catalogue is not configured."
  });

  const admin = createClient(URL, SERVICE, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data, error } = await admin
    .from("route_providers")
    .select("provider_key,provider_name,provider_type,province,base_url,default_confidence_band,verification_status,public_safe,private_provider_requires_accreditation_check,updated_at")
    .in("verification_status", ["VERIFIED", "NEEDS_REVIEW"])
    .order("provider_type", { ascending: true })
    .order("provider_name", { ascending: true })
    .limit(500);

  if (error) {
    console.error("public provider catalogue read failed", error.code ?? "unknown");
    return json(503, {
      ok: false, code: "CATALOGUE_READ_FAILED",
      error: "The verified provider register could not be loaded. The static regulator links remain available."
    });
  }

  const providers = (data ?? [])
    .filter((item) => TYPES.has(item.provider_type))
    .map((item) => {
      const verifiedAndPublicSafe = item.verification_status === "VERIFIED" && item.public_safe === true;
      const officialUrl = typeof item.base_url === "string" &&
        /^https:\/\//i.test(item.base_url) ? item.base_url : null;
      return {
        providerKey: item.provider_key,
        name: item.provider_name,
        type: item.provider_type,
        province: item.province,
        officialUrl,
        confidenceBand: item.default_confidence_band,
        verificationStatus: item.verification_status,
        directoryOnly: !verifiedAndPublicSafe,
        recommendationEligible: verifiedAndPublicSafe,
        accreditationCheckRequired: item.private_provider_requires_accreditation_check === true,
        recordUpdatedAt: item.updated_at
      };
    });

  return json(200, {
    ok: true,
    schema: "kingsmen.provider-directory.v2",
    generatedAt: new Date().toISOString(),
    count: providers.length,
    providers,
    boundaries: {
      includesDirectoryOnlyReviewRequiredRecords: true,
      directoryOnlyRecordsAreNotRecommendations: true,
      blockedProvidersExcluded: true,
      programmeOpeningsIncluded: false,
      programmeEligibilityOrDeadlineImplied: false,
      recordUpdatedAtIsNotFreshnessProof: true
    }
  });
});