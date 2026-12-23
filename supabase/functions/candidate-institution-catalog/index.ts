import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const TYPES = new Set([
  "UNIVERSITY", "TVET", "PRIVATE_COLLEGE", "SETA", "LEARNERSHIP_PROVIDER",
  "EMPLOYER", "BURSARY_PROVIDER", "GOVERNMENT_AUTHORITY", "QUALITY_AUTHORITY",
  "ACCOMMODATION_PROVIDER"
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
    .select("provider_key,provider_name,provider_type,province,base_url,default_confidence_band,verification_status,public_safe,updated_at")
    .eq("public_safe", true)
    .eq("verification_status", "VERIFIED")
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
    .filter((item) => typeof item.base_url === "string" &&
      item.base_url.startsWith("https://") &&
      TYPES.has(item.provider_type))
    .map((item) => ({
      providerKey: item.provider_key,
      name: item.provider_name,
      type: item.provider_type,
      province: item.province,
      officialUrl: item.base_url,
      confidenceBand: item.default_confidence_band,
      verificationStatus: item.verification_status,
      recordUpdatedAt: item.updated_at
    }));

  return json(200, {
    ok: true,
    schema: "kingsmen.public-provider-catalogue.v1",
    generatedAt: new Date().toISOString(),
    count: providers.length,
    providers,
    boundaries: {
      publicSafeProvidersOnly: true,
      excludesUnverifiedProviders: true,
      programmeOpeningsIncluded: false,
      programmeEligibilityOrDeadlineImplied: false,
      recordUpdatedAtIsNotFreshnessProof: true
    }
  });
});