"use client";

import { useCallback, useEffect, useState } from "react";
import { getCandidateSessionState } from "@/lib/candidate-session";

type RouteProgramme = {
  programmeKey: string | null;
  title: string | null;
  routeType: string | null;
  province: string | null;
  deliveryMode: string | null;
  applicationMethod: string | null;
  eligibilitySummary: string | null;
  provider: { name: string | null; type: string | null; province: string | null };
  officialUrl: string | null;
  sourceCheckedAt: string | null;
  sourceFreshUntil: string | null;
  sourceVerified: boolean;
  availability: string;
  requirements: { type: string | null; text: string | null; documentType: string | null; officialUrl: string | null }[];
  deadlines: { type: string | null; date: string | null; text: string | null; officialUrl: string | null }[];
  fees: { type: string | null; amountCents: number | null; currency: string; text: string | null; officialUrl: string | null }[];
};

type WorkbenchItem = {
  workbenchRef: string | null;
  programmeKey: string | null;
  status: string | null;
  readinessStatus: string | null;
  documentReadinessStatus: string | null;
  sourceConfidenceBand: string;
  portalHealthStatus: string | null;
  manualFallbackRequired: boolean;
  nextAction: string | null;
  sourceRefreshRequired: boolean;
  updatedAt: string | null;
};

type ReadinessSnapshot = {
  snapshotRef: string | null;
  programmeKey: string | null;
  status: string | null;
  blockers: string[];
  warnings: string[];
  nextActions: string[];
  summary: string | null;
  createdAt: string | null;
};

type CaoParent = {
  parentApplicationId: string;
  countsAsOneKingsmenApplication: true;
  childChoicesCountAsSeparateApplications: false;
  candidatePreferenceOrderPreserved: true;
  automaticReorderApplied: false;
  choices: {
    choiceRef: string | null;
    choiceNumber: number;
    institution: string | null;
    programme: string | null;
    programmeCode: string | null;
    sourceUrl: string | null;
    sourceVerified: boolean;
    sourceReviewRequired?: boolean;
    status: string | null;
    updatedAt: string | null;
  }[];
};

type NsfasCase = {
  caseRef: string | null;
  supportType: string | null;
  status: string | null;
  portalStatus: string | null;
  requiredDocuments: string[];
  nextAction: string | null;
  updatedAt: string | null;
};

type ManualPackage = {
  packageRef: string | null;
  applicationId: string | null;
  reasonCode: string | null;
  reason: string | null;
  steps: string[];
  requiredDocuments: string[];
  sourceLinks: string[];
  status: string | null;
  updatedAt: string | null;
};

type ReadModel = {
  ok: true;
  status: "OK";
  productionReady: false;
  generatedAt: string;
  programmes: RouteProgramme[];
  workbenchItems: WorkbenchItem[];
  readinessSnapshots: ReadinessSnapshot[];
  caoParentApplications: CaoParent[];
  nsfasSupportCases: NsfasCase[];
  manualPackages: ManualPackage[];
  emptyReason: string | null;
  safety: {
    candidateIdentityVerified: true;
    candidateScopeResolvedFromVerifiedServerLink: true;
    candidateIdentifierAcceptedFromRequest: false;
    candidateCanVerifySource: false;
    candidateCanMarkPaid: false;
    candidateCanMarkSubmitted: false;
    providerSubmissionSent: false;
    paymentProcessed: false;
    externalWritePerformed: false;
    caoChoiceOrderChanged: false;
  };
};

type ApiError = { ok?: false; code?: string; message?: string; productionReady?: false };
type Payload = ReadModel | ApiError;

function formatDate(value?: string | null): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" });
}

function textOr(value: string | null | undefined, fallback = "Not recorded") {
  return value?.trim() || fallback;
}

function isSafeHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function formatFee(fee: RouteProgramme["fees"][number]): string {
  if (fee.text?.trim()) return fee.text;
  if (fee.amountCents === null || !Number.isSafeInteger(fee.amountCents) || fee.amountCents < 0) {
    return textOr(fee.type, "Not confirmed");
  }
  const currency = /^[A-Z]{3}$/.test(fee.currency) ? fee.currency : "ZAR";
  try {
    return (fee.amountCents / 100).toLocaleString("en-ZA", { style: "currency", currency });
  } catch {
    return (fee.amountCents / 100).toFixed(2) + " " + currency;
  }
}

function pathwayLabel(value: string | null) {
  const labels: Record<string, string> = {
    UNIVERSITY: "University", TVET: "TVET", SETA: "SETA", LEARNERSHIP: "Learnership",
    INTERNSHIP: "Internship", APPRENTICESHIP: "Apprenticeship", EMPLOYMENT: "Employment",
    PRIVATE_COLLEGE: "Private college", NSFAS: "NSFAS", CAO: "CAO", HIGHER_EDUCATION: "Higher education"
  };
  return value ? labels[value] ?? value.replaceAll("_", " ") : "Route";
}

function readFriendlyError(payload: ApiError, status: number) {
  if (status === 401 || payload.code === "AUTHENTICATION_REQUIRED" || payload.code === "SESSION_INVALID") {
    return "Your sign-in session is missing or expired. Sign in again to view your Route Universe.";
  }
  if (status === 403 || payload.code === "CANDIDATE_IDENTITY_REVIEW_REQUIRED") {
    return "Your Kingsmen identity has not been reviewer-verified yet. Open Identity review to request the authorised check.";
  }
  if (payload.code === "ACTIVE_CANDIDATE_REQUIRED") {
    return "The linked Kingsmen candidate record is inactive. Contact Kingsmen support for an authorised review.";
  }
  if (payload.code === "WORKBENCH_AUTH_NOT_CONFIGURED" || payload.code === "WORKBENCH_ADAPTER_NOT_CONFIGURED") {
    return "The Route Universe service is not configured for this deployment.";
  }
  return payload.message || "The verified Route Universe could not be loaded. No application or provider state was changed.";
}

export function N06RouteUniversePanel() {
  const [data, setData] = useState<ReadModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [lastLoaded, setLastLoaded] = useState<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const session = getCandidateSessionState();
      if (session.status !== "ready") {
        const message = session.status === "not_configured"
          ? "Candidate sign-in is not configured for this deployment."
          : session.status === "expired"
            ? "Your sign-in session has expired. Sign in again."
            : session.status === "unreadable"
              ? "Your browser session could not be read. Sign in again."
              : "Sign in to view your verified Route Universe.";
        throw new Error(message);
      }

      const response = await fetch("/api/candidate/workbench/readiness", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + session.token,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({}),
        cache: "no-store",
        redirect: "error"
      });

      let payload: Payload;
      try { payload = await response.json() as Payload; }
      catch { throw new Error("The Route Universe service returned an unreadable response."); }

      if (!response.ok || payload.ok !== true) {
        throw new Error(readFriendlyError(payload as ApiError, response.status));
      }

      const result = payload as ReadModel;
      if (result.productionReady !== false
        || result.safety?.candidateIdentityVerified !== true
        || result.safety?.candidateCanVerifySource !== false
        || result.safety?.candidateCanMarkPaid !== false
        || result.safety?.candidateCanMarkSubmitted !== false
        || result.safety?.caoChoiceOrderChanged !== false
        || result.safety?.candidateIdentifierAcceptedFromRequest !== false
        || result.safety?.candidateScopeResolvedFromVerifiedServerLink !== true
        || result.safety?.providerSubmissionSent !== false
        || result.safety?.paymentProcessed !== false
        || result.safety?.externalWritePerformed !== false
        || !Array.isArray(result.programmes)
        || !Array.isArray(result.workbenchItems)
        || !Array.isArray(result.readinessSnapshots)
        || !Array.isArray(result.caoParentApplications)
        || !Array.isArray(result.nsfasSupportCases)
        || !Array.isArray(result.manualPackages)
        || result.programmes.some((programme) =>
          programme.sourceVerified !== true
          || programme.availability !== "OPEN"
          || !isSafeHttpsUrl(programme.officialUrl)
          || !Array.isArray(programme.requirements)
          || !Array.isArray(programme.deadlines)
          || !Array.isArray(programme.fees))) {
        throw new Error("The Route Universe response failed its safety checks. No records were displayed.");
      }

      setData(result);
      setLastLoaded(result.generatedAt);
    } catch (caught) {
      setData(null);
      setError(caught instanceof Error ? caught.message : "The Route Universe could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const counts = data ? [
    { label: "Fresh verified routes", value: data.programmes.length },
    { label: "Your workbench items", value: data.workbenchItems.length },
    { label: "Readiness snapshots", value: data.readinessSnapshots.length },
    { label: "CAO parent applications", value: data.caoParentApplications.length },
    { label: "NSFAS support cases", value: data.nsfasSupportCases.length },
    { label: "Manual support packages", value: data.manualPackages.length }
  ] : [];

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="route-universe-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-amber-700">Read-only · Verified source gate</p>
          <h2 id="route-universe-heading" className="mt-2 text-xl font-bold text-slate-950">Route Universe and your workbench</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Only routes with current official evidence and a safe provider record are shown as open. Your private workbench records are resolved from your reviewer-verified Kingsmen identity. This panel cannot submit applications, verify sources, mark payments, or change CAO choice order.</p>
        </div>
        <button type="button" onClick={() => void load(true)} disabled={loading || refreshing}
          className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800 hover:border-slate-500 disabled:opacity-50">
          {loading || refreshing ? "Refreshing…" : "Refresh Route Universe"}
        </button>
      </div>

      {error ? (
        <div role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          <strong className="block">Route Universe unavailable</strong>
          <p className="mt-1">{error}</p>
          {error.includes("Identity") || error.includes("identity") ? <a href="/candidate/identity-review" className="mt-2 inline-flex font-semibold underline">Open identity review</a> : null}
        </div>
      ) : null}

      {loading && !data ? <p className="mt-5 text-sm text-slate-600" role="status">Checking session and current source evidence…</p> : null}

      {data ? (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {counts.map((item) => (
              <div key={item.label} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-semibold text-slate-600">{item.label}</p>
                <p className="mt-2 text-2xl font-bold text-slate-950">{item.value}</p>
              </div>
            ))}
          </div>

          <p className="mt-4 text-xs text-slate-500">Generated {formatDate(lastLoaded)} · production-ready remains false.</p>

          {data.programmes.length === 0 ? (
            <div className="mt-5 rounded-xl border border-slate-200 p-4">
              <h3 className="font-semibold text-slate-900">No route currently qualifies for verified display</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">{data.emptyReason || "No route currently satisfies the official source, evidence and freshness checks. This does not prove that no opportunities exist."}</p>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <h3 className="font-semibold text-slate-900">Currently verified routes</h3>
              {data.programmes.map((programme) => (
                <article key={programme.programmeKey || programme.title || programme.officialUrl} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h4 className="font-semibold text-slate-950">{textOr(programme.title, "Unnamed route")}</h4>
                      <p className="mt-1 text-sm text-slate-600">{textOr(programme.provider.name, "Provider not recorded")} · {pathwayLabel(programme.routeType)}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800">Official source verified</span>
                  </div>
                  <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    <div><dt className="text-xs text-slate-500">Province</dt><dd className="mt-1">{textOr(programme.province || programme.provider.province, "Not recorded")}</dd></div>
                    <div><dt className="text-xs text-slate-500">Delivery mode</dt><dd className="mt-1">{textOr(programme.deliveryMode)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Application route</dt><dd className="mt-1">{textOr(programme.applicationMethod)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Source last checked</dt><dd className="mt-1">{formatDate(programme.sourceCheckedAt)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Source freshness expires</dt><dd className="mt-1">{formatDate(programme.sourceFreshUntil)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Evidence-supported fees</dt><dd className="mt-1">{programme.fees.length ? programme.fees.map(formatFee).join(" · ") : "Not confirmed"}</dd></div>
                  </dl>
                  {programme.eligibilitySummary ? <p className="mt-3 text-sm leading-6 text-slate-700">{programme.eligibilitySummary}</p> : null}
                  {programme.deadlines.length ? <div className="mt-3"><h5 className="text-xs font-bold uppercase tracking-wide text-slate-600">Current evidenced deadlines</h5><ul className="mt-1 list-disc pl-5 text-sm leading-6">{programme.deadlines.map((deadline, i) => <li key={(deadline.type || "deadline") + i}>{deadline.text || deadline.date || "Details not recorded"}</li>)}</ul></div> : null}
                  {programme.requirements.length ? <div className="mt-3"><h5 className="text-xs font-bold uppercase tracking-wide text-slate-600">Current evidenced requirements</h5><ul className="mt-1 list-disc pl-5 text-sm leading-6">{programme.requirements.slice(0, 8).map((requirement, i) => <li key={(requirement.type || "requirement") + i}>{requirement.text || "Requirement text not recorded"}{requirement.documentType ? " · " + requirement.documentType : ""}</li>)}</ul></div> : null}
                  {programme.officialUrl ? <a href={programme.officialUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800 underline underline-offset-2">Open official source</a> : null}
                </article>
              ))}
            </div>
          )}

          {data.workbenchItems.length ? (
            <div className="mt-6">
              <h3 className="font-semibold text-slate-900">Your saved workbench records</h3>
              <div className="mt-3 space-y-3">
                {data.workbenchItems.map((item, index) => (
                  <article key={item.workbenchRef || "workbench-" + index} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap justify-between gap-2"><strong>{textOr(item.programmeKey, "Route awaiting source review")}</strong><span className="text-xs font-semibold">{textOr(item.readinessStatus)}</span></div>
                    <p className="mt-2 text-sm text-slate-600">Status: {textOr(item.status)} · Documents: {textOr(item.documentReadinessStatus)} · Portal: {textOr(item.portalHealthStatus)} · Next action: {textOr(item.nextAction)}</p>
                    {item.manualFallbackRequired ? <p className="mt-2 text-sm text-amber-800">Manual workflow is required for this route.</p> : null}
                  </article>
                ))}
              </div>
            </div>
          ) : null}

          {data.readinessSnapshots.length ? (
            <div className="mt-6">
              <h3 className="font-semibold text-slate-900">Latest readiness checks</h3>
              <div className="mt-3 space-y-3">
                {data.readinessSnapshots.slice(0, 10).map((item) => (
                  <article key={item.snapshotRef || item.createdAt} className="rounded-xl border border-slate-200 p-4">
                    <strong>{textOr(item.programmeKey, "Route awaiting source review")}</strong>
                    <p className="mt-1 text-sm">Status: {textOr(item.status)}</p>
                    {item.summary ? <p className="mt-2 text-sm leading-6 text-slate-600">{item.summary}</p> : null}
                    {item.blockers.length ? <p className="mt-2 text-sm">Blockers: {item.blockers.join("; ")}</p> : null}
                    {item.warnings.length ? <p className="mt-2 text-sm text-amber-800">Warnings: {item.warnings.join("; ")}</p> : null}
                    {item.nextActions.length ? <p className="mt-2 text-sm">Next actions: {item.nextActions.join("; ")}</p> : null}
                  </article>
                ))}
              </div>
            </div>
          ) : null}

          {data.caoParentApplications.length ? (
            <div className="mt-6 rounded-xl border border-slate-200 p-4">
              <h3 className="font-semibold text-slate-900">CAO parent applications</h3>
              {data.caoParentApplications.map((parent) => (
                <div key={parent.parentApplicationId} className="mt-3 border-t border-slate-100 pt-3">
                  <p className="text-sm font-semibold">One Kingsmen managed application · {parent.choices.length} child choices</p>
                  <p className="mt-1 text-xs text-slate-500">Your preference order is preserved. Kingsmen has not automatically reordered your choices.</p>
                  <ol className="mt-2 list-decimal pl-5 text-sm leading-6">
                    {parent.choices.map((choice) => <li key={choice.choiceRef || choice.choiceNumber}>{textOr(choice.institution)} — {textOr(choice.programme)} · {choice.sourceVerified ? "official source verified" : "source review required"}</li>)}
                  </ol>
                </div>
              ))}
            </div>
          ) : null}

          {data.nsfasSupportCases.length || data.manualPackages.length ? (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {data.nsfasSupportCases.length ? <section className="rounded-xl border border-slate-200 p-4"><h3 className="font-semibold">Your NSFAS support cases</h3><ul className="mt-3 space-y-2 text-sm leading-6">{data.nsfasSupportCases.map((item) => <li key={item.caseRef || item.nextAction}><strong>{textOr(item.caseRef)}</strong> — {textOr(item.status)} · Next: {textOr(item.nextAction)}</li>)}</ul></section> : null}
              {data.manualPackages.length ? <section className="rounded-xl border border-slate-200 p-4"><h3 className="font-semibold">Manual application support</h3><ul className="mt-3 space-y-2 text-sm leading-6">{data.manualPackages.map((item) => <li key={item.packageRef || item.applicationId}><strong>{textOr(item.packageRef)}</strong> — {textOr(item.reason)} · {textOr(item.status)}</li>)}</ul></section> : null}
            </div>
          ) : null}
        </>
      ) : null}

      <p className="mt-5 text-xs leading-5 text-slate-500">Safety: this read model cannot confirm provider receipt, mark a payment as processed, submit an application, or guarantee admission, funding, placement, employment or outcomes.</p>
    </section>
  );
}
