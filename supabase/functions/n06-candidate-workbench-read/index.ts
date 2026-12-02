import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const MAX_REQUEST_BYTES = 8 * 1024;
const MAX_BEARER_CHARS = 16 * 1024;
const MAX_ROWS = 250;
const FRESHNESS_MS = 24 * 60 * 60 * 1000;
const STAGING_ORIGIN = "https://kingsmen-portal-staging.netlify.app";
const SAFE_RESPONSE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store, max-age=0",
  "Pragma": "no-cache",
  "X-Content-Type-Options": "nosniff",
  "Vary": "Origin, Authorization"
};

type Row = Record<string, unknown>;

function response(body: unknown, status = 200, origin?: string) {
  const headers = new Headers(SAFE_RESPONSE_HEADERS);
  if (origin === STAGING_ORIGIN) {
    headers.set("Access-Control-Allow-Origin", STAGING_ORIGIN);
    headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function unavailable(code = "N06_WORKBENCH_DATA_UNAVAILABLE") {
  return response({
    ok: false,
    productionReady: false,
    code,
    message: "The verified route read model is unavailable. No application, payment, source-verification or provider-submission state was changed."
  }, 503);
}

export async function readBoundedBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("BODY_REQUIRED");
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > MAX_REQUEST_BYTES) {
        try { await reader.cancel(); } catch { /* Keep the limit failure. */ }
        throw new RangeError("BODY_TOO_LARGE");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

function cleanText(value: unknown, max = 300): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized || normalized.length > max) return null;
  return normalized;
}

export function safeHttpsUrl(value: unknown): string | null {
  const text = cleanText(value, 2048);
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function stringArray(value: unknown, cap = 20, itemMax = 300): string[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, cap).map((item) => cleanText(item, itemMax)).filter((item): item is string => Boolean(item));
}

export function validFreshObservation(row: Row, now: Date, cutoff: Date): boolean {
  const observedAt = row.observed_at ? new Date(String(row.observed_at)) : null;
  const checkedAt = row.last_checked_at ? new Date(String(row.last_checked_at)) : null;
  const staleAfter = row.stale_after ? new Date(String(row.stale_after)) : null;
  const validUntil = row.valid_until === null || row.valid_until === undefined ? null : new Date(String(row.valid_until));
  const evidence = Array.isArray(row.evidence_refs)
    ? row.evidence_refs.filter((reference) => typeof reference === "string" && reference.trim().length > 0)
    : [];
  return row.observation_status === "VERIFIED"
    && row.source_confidence === "OFFICIAL_VERIFIED"
    && observedAt !== null && Number.isFinite(observedAt.getTime())
    && checkedAt !== null && Number.isFinite(checkedAt.getTime())
    && staleAfter !== null && Number.isFinite(staleAfter.getTime())
    && observedAt <= checkedAt
    && checkedAt <= now
    && checkedAt >= cutoff
    && staleAfter > now
    && (validUntil === null || (Number.isFinite(validUntil.getTime()) && validUntil > now))
    && evidence.length > 0;
}

export function currentRow(row: Row, cutoff: Date): boolean {
  if (!row.updated_at) return false;
  const updated = new Date(String(row.updated_at));
  return Number.isFinite(updated.getTime()) && updated <= new Date() && updated >= cutoff;
}

function sourceIsFresh(url: unknown, observations: Map<string, Row>, now: Date, cutoff: Date): Row | null {
  const safeUrl = safeHttpsUrl(url);
  if (!safeUrl) return null;
  const found = observations.get(safeUrl);
  return found && validFreshObservation(found, now, cutoff) ? found : null;
}

function safeArrayField(row: Row, key: string, cap = 20): string[] {
  return stringArray(row[key], cap);
}

export async function handleN06CandidateWorkbenchRead(request: Request): Promise<Response> {
  const origin = request.headers.get("origin") ?? undefined;
  if (origin && origin !== STAGING_ORIGIN) {
    return response({ ok: false, productionReady: false, code: "ORIGIN_NOT_ALLOWED" }, 403);
  }
  if (request.method === "OPTIONS") {
    if (origin !== STAGING_ORIGIN) return response({ ok: false, productionReady: false, code: "ORIGIN_NOT_ALLOWED" }, 403);
    return new Response(null, { status: 204, headers: {
      ...SAFE_RESPONSE_HEADERS,
      "Access-Control-Allow-Origin": STAGING_ORIGIN,
      "Access-Control-Allow-Headers": "authorization, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS"
    } });
  }
  if (request.method !== "POST") return response({ ok: false, productionReady: false, code: "METHOD_NOT_ALLOWED" }, 405, origin);

  const authorization = request.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!bearer || bearer[1].length > MAX_BEARER_CHARS) {
    return response({ ok: false, productionReady: false, code: "AUTHENTICATION_REQUIRED" }, 401, origin);
  }

  let body: unknown;
  try {
    body = await readBoundedBody(request);
  } catch (error) {
    const oversized = error instanceof RangeError && error.message === "BODY_TOO_LARGE";
    return response({
      ok: false,
      productionReady: false,
      code: oversized ? "REQUEST_BODY_TOO_LARGE" : "REQUEST_BODY_INVALID"
    }, oversized ? 413 : 400, origin);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return response({ ok: false, productionReady: false, code: "REQUEST_BODY_INVALID" }, 400, origin);
  }
  const input = body as Record<string, unknown>;
  if (input.action !== "readiness" || Object.keys(input).some((key) => key !== "action")) {
    return response({ ok: false, productionReady: false, code: "REQUEST_ACTION_INVALID" }, 400, origin);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return unavailable("N06_WORKBENCH_CONFIGURATION_MISSING");

  try {
    const authClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: authError } = await authClient.auth.getUser(bearer[1]);
    if (authError || !userData.user) {
      return response({ ok: false, productionReady: false, code: "SESSION_INVALID" }, 401, origin);
    }

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: identityLink, error: identityError } = await admin
      .from("candidate_auth_identity_links")
      .select("candidate_id,link_status,verified_at,verified_by")
      .eq("supabase_user_id", userData.user.id)
      .maybeSingle();

    if (identityError) return unavailable("N06_IDENTITY_LOOKUP_UNAVAILABLE");
    const verifiedAt = identityLink?.verified_at ? new Date(String(identityLink.verified_at)) : null;
    if (!identityLink
      || identityLink.link_status !== "VERIFIED"
      || !verifiedAt
      || !Number.isFinite(verifiedAt.getTime())
      || verifiedAt > new Date()
      || !cleanText(identityLink.verified_by, 200)) {
      return response({
        ok: false,
        productionReady: false,
        code: "CANDIDATE_IDENTITY_REVIEW_REQUIRED",
        message: "The authenticated account is not linked to a reviewer-verified Kingsmen candidate. No candidate records were returned."
      }, 403, origin);
    }

    const candidateId = cleanText(identityLink.candidate_id, 80);
    if (!candidateId) return unavailable("N06_IDENTITY_LINK_INVALID");
    const { data: candidate, error: candidateError } = await admin
      .from("candidates").select("id,is_active").eq("id", candidateId).maybeSingle();
    if (candidateError) return unavailable("N06_CANDIDATE_LOOKUP_UNAVAILABLE");
    if (!candidate || candidate.is_active !== true) {
      return response({ ok: false, productionReady: false, code: "ACTIVE_CANDIDATE_REQUIRED" }, 403, origin);
    }

    const now = new Date();
    const cutoff = new Date(now.getTime() - FRESHNESS_MS);
    const cutoffText = cutoff.toISOString();

    const [programmesResult, observationsResult, workbenchResult, readinessResult, caoResult, nsfasResult, manualResult] = await Promise.all([
      admin.from("route_programmes")
        .select("id,provider_id,programme_key,programme_name,route_type,province,delivery_mode,application_method,source_url,source_confidence_band,route_status,availability_status,eligibility_summary,updated_at")
        .eq("route_status", "VERIFIED").eq("availability_status", "OPEN").eq("source_confidence_band", "A")
        .gte("updated_at", cutoffText).not("source_url", "is", null)
        .order("updated_at", { ascending: false }).limit(MAX_ROWS),
      admin.from("external_source_observations")
        .select("id,source_url,source_confidence,observation_status,observed_at,last_checked_at,stale_after,valid_until,evidence_refs")
        .order("observed_at", { ascending: false }).order("id", { ascending: false }).limit(2000),
      admin.from("application_workbench_items")
        .select("workbench_ref,application_id,programme_id,workbench_status,route_readiness_status,document_readiness_status,source_confidence_band,portal_health_status,map_fallback_required,priority_score,next_action,updated_at")
        .eq("candidate_id", candidateId).order("updated_at", { ascending: false }).limit(100),
      admin.from("route_readiness_snapshots")
        .select("snapshot_ref,application_id,programme_id,readiness_status,blockers,warnings,next_actions,summary,created_at")
        .eq("candidate_id", candidateId).order("created_at", { ascending: false }).limit(100),
      admin.from("cao_choice_items")
        .select("application_id,cao_choice_ref,choice_number,institution_name,programme_name,cao_programme_code,source_url,source_confidence_band,choice_status,updated_at")
        .eq("candidate_id", candidateId).order("choice_number", { ascending: true }).limit(100),
      admin.from("nsfas_support_cases")
        .select("nsfas_case_ref,support_type,support_status,mynfsas_status,required_documents,next_action,updated_at")
        .eq("candidate_id", candidateId).order("updated_at", { ascending: false }).limit(100),
      admin.from("map_manual_packages")
        .select("map_ref,application_id,reason_code,reason_summary,manual_steps,required_documents,source_links,package_status,updated_at")
        .eq("candidate_id", candidateId).order("updated_at", { ascending: false }).limit(100)
    ]);

    if (programmesResult.error || observationsResult.error || workbenchResult.error
      || readinessResult.error || caoResult.error || nsfasResult.error || manualResult.error) {
      return unavailable();
    }

    const observationRows = (observationsResult.data ?? []) as Row[];
    const latestObservationByUrl = new Map<string, Row>();
    for (const row of observationRows) {
      const sourceUrl = safeHttpsUrl(row.source_url);
      if (sourceUrl && !latestObservationByUrl.has(sourceUrl)) latestObservationByUrl.set(sourceUrl, row);
    }

    const programmeRows = (programmesResult.data ?? []) as Row[];
    const providerIds = [...new Set(programmeRows.map((row) => cleanText(row.provider_id, 80)).filter((id): id is string => Boolean(id)))];
    const providersResult = providerIds.length
      ? await admin.from("route_providers")
          .select("id,provider_name,provider_type,province,default_confidence_band,verification_status,public_safe,private_provider_requires_accreditation_check,updated_at")
          .in("id", providerIds).eq("verification_status", "VERIFIED").eq("default_confidence_band", "A")
          .eq("public_safe", true).eq("private_provider_requires_accreditation_check", false).limit(MAX_ROWS)
      : { data: [], error: null };
    if (providersResult.error) return unavailable();

    const providerById = new Map<string, Row>();
    for (const provider of (providersResult.data ?? []) as Row[]) {
      const id = cleanText(provider.id, 80);
      if (id && currentRow(provider, cutoff)) providerById.set(id, provider);
    }

    const freshProgrammes = programmeRows.filter((programme) => {
      const providerId = cleanText(programme.provider_id, 80);
      const sourceUrl = safeHttpsUrl(programme.source_url);
      return currentRow(programme, cutoff)
        && providerId !== null
        && providerById.has(providerId)
        && sourceUrl !== null
        && sourceIsFresh(sourceUrl, latestObservationByUrl, now, cutoff) !== null;
    });
    const programmeIds = freshProgrammes.map((row) => cleanText(row.id, 80)).filter((id): id is string => Boolean(id));

    const [requirementsResult, deadlinesResult, feesResult] = programmeIds.length ? await Promise.all([
      admin.from("route_requirements")
        .select("programme_id,requirement_key,requirement_type,requirement_text,document_type,source_url,source_confidence_band,verification_status,updated_at")
        .in("programme_id", programmeIds).eq("verification_status", "VERIFIED").eq("source_confidence_band", "A")
        .gte("updated_at", cutoffText).limit(1000),
      admin.from("route_deadlines")
        .select("programme_id,deadline_key,deadline_type,deadline_date,deadline_text,source_url,source_confidence_band,verification_status,updated_at")
        .in("programme_id", programmeIds).eq("verification_status", "VERIFIED").eq("source_confidence_band", "A")
        .gte("updated_at", cutoffText).limit(1000),
      admin.from("route_fees")
        .select("programme_id,fee_key,fee_type,amount_cents,currency,fee_text,source_url,source_confidence_band,verification_status,updated_at")
        .in("programme_id", programmeIds).eq("verification_status", "VERIFIED").eq("source_confidence_band", "A")
        .gte("updated_at", cutoffText).limit(1000)
    ]) : [
      { data: [], error: null }, { data: [], error: null }, { data: [], error: null }
    ];

    if (requirementsResult.error || deadlinesResult.error || feesResult.error) return unavailable();
    const freshEvidenceUrl = (value: unknown) => sourceIsFresh(value, latestObservationByUrl, now, cutoff) !== null;
    const byProgramme = <T extends Row>(rows: T[], programmeId: string | null): T[] => programmeId
      ? rows.filter((row) => row.programme_id === programmeId && freshEvidenceUrl(row.source_url) && currentRow(row, cutoff))
      : [];

    const programmes = freshProgrammes.slice(0, 100).map((row) => {
      const programmeId = cleanText(row.id, 80);
      const provider = programmeId ? providerById.get(cleanText(row.provider_id, 80) ?? "") : undefined;
      const programmeUrl = safeHttpsUrl(row.source_url);
      const observation = programmeUrl ? sourceIsFresh(programmeUrl, latestObservationByUrl, now, cutoff) : null;
      const requirements = byProgramme((requirementsResult.data ?? []) as Row[], programmeId)
        .slice(0, 50).map((item) => ({
          type: cleanText(item.requirement_type, 80),
          text: cleanText(item.requirement_text, 1000),
          documentType: cleanText(item.document_type, 100),
          officialUrl: safeHttpsUrl(item.source_url)
        }));
      const deadlines = byProgramme((deadlinesResult.data ?? []) as Row[], programmeId)
        .slice(0, 20).map((item) => ({
          type: cleanText(item.deadline_type, 80),
          date: cleanText(item.deadline_date, 40),
          text: cleanText(item.deadline_text, 500),
          officialUrl: safeHttpsUrl(item.source_url)
        }));
      const fees = byProgramme((feesResult.data ?? []) as Row[], programmeId)
        .slice(0, 20).map((item) => ({
          type: cleanText(item.fee_type, 80),
          amountCents: Number.isInteger(item.amount_cents) ? item.amount_cents : null,
          currency: typeof item.currency === "string" && /^[A-Z]{3}$/.test(item.currency) ? item.currency : "ZAR",
          text: cleanText(item.fee_text, 500),
          officialUrl: safeHttpsUrl(item.source_url)
        }));
      return {
        programmeKey: cleanText(row.programme_key, 120),
        title: cleanText(row.programme_name, 240),
        routeType: cleanText(row.route_type, 80),
        province: cleanText(row.province, 80),
        deliveryMode: cleanText(row.delivery_mode, 80),
        applicationMethod: cleanText(row.application_method, 80),
        eligibilitySummary: cleanText(row.eligibility_summary, 1000),
        provider: {
          name: cleanText(provider?.provider_name, 240),
          type: cleanText(provider?.provider_type, 80),
          province: cleanText(provider?.province, 80)
        },
        officialUrl: programmeUrl,
        sourceCheckedAt: observation?.last_checked_at ?? null,
        sourceFreshUntil: observation?.stale_after ?? null,
        sourceVerified: true,
        availability: "OPEN",
        requirements,
        deadlines,
        fees
      };
    }).filter((item) => item.programmeKey && item.title && item.officialUrl);

    const programmeKeyById = new Map<string, string>();
    for (const row of freshProgrammes) {
      const id = cleanText(row.id, 80);
      const key = cleanText(row.programme_key, 120);
      if (id && key) programmeKeyById.set(id, key);
    }
    const validProgrammeIds = new Set(programmeKeyById.keys());

    const workbenchItems = ((workbenchResult.data ?? []) as Row[]).map((item) => {
      const programmeId = cleanText(item.programme_id, 80);
      const sourceReady = programmeId !== null && validProgrammeIds.has(programmeId);
      return {
        workbenchRef: cleanText(item.workbench_ref, 120),
        applicationId: cleanText(item.application_id, 80),
        programmeKey: programmeId ? programmeKeyById.get(programmeId) ?? null : null,
        status: cleanText(item.workbench_status, 80),
        readinessStatus: sourceReady ? cleanText(item.route_readiness_status, 80) : "SOURCE_REVIEW_REQUIRED",
        documentReadinessStatus: cleanText(item.document_readiness_status, 80),
        sourceConfidenceBand: sourceReady ? "A" : "C",
        portalHealthStatus: cleanText(item.portal_health_status, 80),
        manualFallbackRequired: item.map_fallback_required === true,
        priorityScore: Number.isFinite(Number(item.priority_score)) ? Number(item.priority_score) : 0,
        nextAction: sourceReady ? cleanText(item.next_action, 120) : "REFRESH_OFFICIAL_SOURCE",
        sourceRefreshRequired: !sourceReady,
        updatedAt: item.updated_at ?? null
      };
    }).filter((item) => item.workbenchRef);

    const readinessSnapshots = ((readinessResult.data ?? []) as Row[]).map((item) => {
      const programmeId = cleanText(item.programme_id, 80);
      const sourceReady = programmeId !== null && validProgrammeIds.has(programmeId);
      return {
        snapshotRef: cleanText(item.snapshot_ref, 120),
        programmeKey: programmeId ? programmeKeyById.get(programmeId) ?? null : null,
        status: sourceReady ? cleanText(item.readiness_status, 80) : "SOURCE_REVIEW_REQUIRED",
        blockers: safeArrayField(item, "blockers"),
        warnings: [
          ...safeArrayField(item, "warnings"),
          ...(!sourceReady ? ["Current official source evidence is missing or stale; verify the source before relying on this readiness snapshot."] : [])
        ].slice(0, 20),
        nextActions: [
          ...safeArrayField(item, "next_actions"),
          ...(!sourceReady ? ["Refresh and re-verify the official source."] : [])
        ].slice(0, 20),
        summary: cleanText(item.summary, 1000),
        createdAt: item.created_at ?? null
      };
    }).filter((item) => item.snapshotRef);

    const caoByParent = new Map<string, Row[]>();
    for (const item of (caoResult.data ?? []) as Row[]) {
      const parentId = cleanText(item.application_id, 80);
      if (!parentId) continue;
      const list = caoByParent.get(parentId) ?? [];
      list.push(item);
      caoByParent.set(parentId, list);
    }
    const caoParentApplications = [...caoByParent.entries()].map(([parentApplicationId, choices]) => ({
      parentApplicationId,
      countsAsOneKingsmenApplication: true,
      childChoicesCountAsSeparateApplications: false,
      candidatePreferenceOrderPreserved: true,
      automaticReorderApplied: false,
      choices: choices.slice().sort((a, b) => Number(a.choice_number) - Number(b.choice_number)).slice(0, 6).map((choice) => ({
        choiceRef: cleanText(choice.cao_choice_ref, 120),
        choiceNumber: Number(choice.choice_number),
        institution: cleanText(choice.institution_name, 240),
        programme: cleanText(choice.programme_name, 240),
        programmeCode: cleanText(choice.cao_programme_code, 80),
        sourceUrl: safeHttpsUrl(choice.source_url),
        sourceVerified: choice.source_confidence_band === "A" && freshEvidenceUrl(choice.source_url),
        status: cleanText(choice.choice_status, 80),
        updatedAt: choice.updated_at ?? null
      }))
    })).slice(0, 50);

    const nsfasSupportCases = ((nsfasResult.data ?? []) as Row[]).map((item) => ({
      caseRef: cleanText(item.nsfas_case_ref, 120),
      supportType: cleanText(item.support_type, 80),
      status: cleanText(item.support_status, 80),
      portalStatus: cleanText(item.mynfsas_status, 80),
      requiredDocuments: safeArrayField(item, "required_documents"),
      nextAction: cleanText(item.next_action, 120),
      updatedAt: item.updated_at ?? null
    })).filter((item) => item.caseRef);

    const manualPackages = ((manualResult.data ?? []) as Row[]).map((item) => ({
      packageRef: cleanText(item.map_ref, 120),
      applicationId: cleanText(item.application_id, 80),
      reasonCode: cleanText(item.reason_code, 80),
      reason: cleanText(item.reason_summary, 1000),
      steps: safeArrayField(item, "manual_steps"),
      requiredDocuments: safeArrayField(item, "required_documents"),
      sourceLinks: stringArray(item.source_links, 20, 2048).map(safeHttpsUrl).filter((value): value is string => Boolean(value) && freshEvidenceUrl(value)),
      status: cleanText(item.package_status, 80),
      updatedAt: item.updated_at ?? null
    })).filter((item) => item.packageRef);

    return response({
      ok: true,
      status: "OK",
      productionReady: false,
      generatedAt: now.toISOString(),
      programmes,
      workbenchItems,
      readinessSnapshots,
      caoParentApplications,
      nsfasSupportCases,
      manualPackages,
      emptyReason: programmes.length === 0
        ? "No route currently satisfies the official-source, evidence, freshness, provider-safety and OPEN-status gates. This does not prove that no opportunities exist."
        : null,
      safety: {
        candidateIdentityVerified: true,
        candidateScopeResolvedFromVerifiedServerLink: true,
        candidateIdentifierAcceptedFromRequest: false,
        candidateCanVerifySource: false,
        candidateCanMarkPaid: false,
        candidateCanMarkSubmitted: false,
        providerSubmissionSent: false,
        paymentProcessed: false,
        externalWritePerformed: false,
        caoChoiceOrderChanged: false
      }
    }, 200, origin);
  } catch {
    return unavailable();
  }
}

if (import.meta.main) {
  Deno.serve(handleN06CandidateWorkbenchRead);
}
