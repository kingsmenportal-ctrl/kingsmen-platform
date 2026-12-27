"use client";

import { useEffect, useState } from "react";
import { getSupabaseAccessToken } from "@/lib/supabase-auth";

const pathways = [
  ["higher_education", "Higher Education", "Universities and degree programmes"],
  ["tvet", "TVET", "Technical and vocational college routes"],
  ["seta_learnership", "SETA programmes & learnerships", "Skills programmes and learnership opportunities"],
  ["internship", "Internships", "Workplace experience opportunities"],
  ["apprenticeship", "Apprenticeships", "Trade training and artisan pathways"],
  ["employment", "Employment", "Jobs and employer application routes"]
] as const;

const workspaceLinks = [
  { href: "/candidate/profile", title: "Reusable candidate profile", description: "Save and reuse your contact and location details across pathways.", action: "Manage profile" },
  { href: "/candidate/applications", title: "Application drafts", description: "Create, save and return to application drafts inside Kingsmen.", action: "Open drafts" },
  { href: "/candidate/institutions", title: "Institution Finder", description: "Explore the institution catalogue and official registers; verify each current programme before applying.", action: "Find institutions" },
  { href: "/candidate/finance", title: "Plans and payments", description: "Review service plans and, when configured, start secure PayFast sandbox checkout.", action: "View plans" },
  { href: "/candidate/outcomes", title: "Application evidence and outcomes", description: "Review application timelines, verified provider receipts and evidence-backed outcomes.", action: "View evidence" },
  { href: "/candidate/identity-review", title: "Identity verification review", description: "Request manual account-link review, submit private evidence and track the reviewer decision.", action: "Review identity status" },
  { href: "/candidate/messages", title: "Message centre", description: "Review communication guidance and tracked updates.", action: "Open messages" },
  { href: "/candidate/support", title: "Support centre", description: "Find help for portal blockers, deadline risk and manual assistance.", action: "Get support" },
  { href: "/candidate/workbench", title: "Application workbench", description: "Review pathway readiness and manage your application journey.", action: "Open workbench" },
  { href: "/candidate/opportunity-matches", title: "Opportunity matches", description: "Explore matching routes backed by official source and freshness checks.", action: "View matches" },
  { href: "/candidate/saved-opportunities", title: "Saved opportunities", description: "Return to opportunities you have saved.", action: "View saved" },
  { href: "/candidate/documents", title: "Document Vault", description: "Access private document storage after identity requirements are satisfied.", action: "Open documents" },
  { href: "/personal-job-desk/application-tracker", title: "Application tracker", description: "Review application tracking information and reported progress.", action: "Track applications" }
] as const;

type EndpointResult = { ok: boolean; status: number; body: Record<string, unknown> };
type Deadline = { title: string; date: string; timestamp: number };

function identityLabel(value: string) {
  return value.replaceAll("_", " ").toLowerCase().replace(/^\w/, c => c.toUpperCase());
}

export default function CandidateDashboardPage() {
  const [authState, setAuthState] = useState<"checking" | "signed-out" | "ready" | "unconfigured">("checking");
  const [identityStatus, setIdentityStatus] = useState("UNKNOWN");
  const [profilePercent, setProfilePercent] = useState<number | null>(null);
  const [profileSavedAt, setProfileSavedAt] = useState<string | null>(null);
  const [applicationCount, setApplicationCount] = useState<number | null>(null);
  const [documentCount, setDocumentCount] = useState<number | null>(null);
  const [matchCount, setMatchCount] = useState<number | null>(null);
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [serviceNotes, setServiceNotes] = useState<string[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function call(url: string, anonKey: string, token: string, fn: string, method: "GET" | "POST", payload?: Record<string, unknown>): Promise<EndpointResult> {
      try {
        const response = await fetch(url.replace(/\/+$/, "") + "/functions/v1/" + fn, {
          method,
          headers: {
            apikey: anonKey,
            Authorization: "Bearer " + token,
            ...(method === "POST" ? { "Content-Type": "application/json" } : {})
          },
          ...(method === "POST" ? { body: JSON.stringify(payload ?? {}) } : {}),
          cache: "no-store"
        });
        const body = await response.json().catch(() => ({})) as Record<string, unknown>;
        return { ok: response.ok, status: response.status, body };
      } catch {
        return { ok: false, status: 0, body: { error: "The service could not be reached." } };
      }
    }

    void (async () => {
      try {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (!url || !anonKey) {
          if (active) {
            setAuthState("unconfigured");
            setError("Supabase is not configured for this deployment. The dashboard has not loaded demo data.");
          }
          return;
        }

        const token = await getSupabaseAccessToken();
        if (!token) {
          if (active) setAuthState("signed-out");
          return;
        }

        const [profileResult, applicationsResult, documentsResult, opportunitiesResult] = await Promise.all([
          call(url, anonKey, token, "candidate-master-profile", "POST", { action: "load" }),
          call(url, anonKey, token, "candidate-application-preparation", "POST", { action: "load" }),
          call(url, anonKey, token, "candidate-private-documents", "GET"),
          call(url, anonKey, token, "n15-candidate-opportunities", "GET")
        ]);
        if (!active) return;

        const notes: string[] = [];
        if (profileResult.ok && profileResult.body.ok === true) {
          const completeness = profileResult.body.completeness as { percent?: number } | undefined;
          if (typeof completeness?.percent === "number") setProfilePercent(completeness.percent);
          setIdentityStatus(typeof profileResult.body.identityStatus === "string" ? profileResult.body.identityStatus : "UNKNOWN");
          setProfileSavedAt(typeof profileResult.body.savedAt === "string" ? profileResult.body.savedAt : null);
        } else if (profileResult.status === 0 || profileResult.status >= 500) {
          notes.push("Profile status could not be loaded from the Supabase profile service.");
        } else if (typeof profileResult.body.code === "string" && profileResult.body.code === "IDENTITY_NOT_VERIFIED") {
          setIdentityStatus("PENDING_REVIEW");
        }

        if (applicationsResult.ok && applicationsResult.body.ready !== false) {
          const trackers = Array.isArray(applicationsResult.body.trackers) ? applicationsResult.body.trackers as Array<Record<string, unknown>> : [];
          const parents = Array.isArray(applicationsResult.body.parentApplications) ? applicationsResult.body.parentApplications as Array<Record<string, unknown>> : [];
          const items = Array.isArray(applicationsResult.body.items) ? applicationsResult.body.items as Array<Record<string, unknown>> : [];
          setApplicationCount(trackers.length + parents.length);
          const pendingDeadlines: Deadline[] = [];
          for (const item of items) {
            const due = typeof item.due_date === "string" ? item.due_date : "";
            const title = typeof item.title === "string" ? item.title : "Application checklist item";
            const time = Date.parse(due);
            if (due && Number.isFinite(time) && time >= Date.now()) pendingDeadlines.push({ title, date: new Date(time).toLocaleDateString("en-ZA", { year: "numeric", month: "short", day: "numeric" }), timestamp: time });
          }
          for (const tracker of trackers) {
            const linked = tracker.candidate_workspace_saved_opportunities as Record<string, unknown> | null | undefined;
            const due = typeof linked?.closing_date === "string" ? linked.closing_date : "";
            const title = typeof linked?.title === "string" ? linked.title : "Saved opportunity deadline";
            const time = Date.parse(due);
            if (due && Number.isFinite(time) && time >= Date.now()) pendingDeadlines.push({ title, date: new Date(time).toLocaleDateString("en-ZA", { year: "numeric", month: "short", day: "numeric" }), timestamp: time });
          }
          setDeadlines(pendingDeadlines.sort((a, b) => a.timestamp - b.timestamp).slice(0, 3));
        } else if (applicationsResult.status === 0 || applicationsResult.status >= 500) {
          notes.push("Application records are temporarily unavailable; no local placeholder records are shown.");
        }

        if (documentsResult.ok && documentsResult.body.ok === true) {
          setDocumentCount(Array.isArray(documentsResult.body.documents) ? documentsResult.body.documents.length : 0);
        } else if (documentsResult.status === 403 || documentsResult.body.code === "IDENTITY_NOT_VERIFIED") {
          notes.push("Private Document Vault access requires a verified candidate identity.");
        } else if (documentsResult.status === 0 || documentsResult.status >= 500) {
          notes.push("Document Vault status could not be confirmed.");
        }

        if (opportunitiesResult.ok && (opportunitiesResult.body.status === "OK" || Array.isArray(opportunitiesResult.body.opportunities))) {
          const matches = Array.isArray(opportunitiesResult.body.opportunities) ? opportunitiesResult.body.opportunities : [];
          setMatchCount(matches.length);
        } else if (opportunitiesResult.status === 403 || opportunitiesResult.body.status === "IDENTITY_REVIEW_REQUIRED") {
          notes.push("Personalised opportunity matching requires a verified candidate identity.");
        } else if (opportunitiesResult.status === 0 || opportunitiesResult.status >= 500) {
          notes.push("Opportunity matches could not be confirmed from the source-backed service.");
        }

        setServiceNotes([...new Set(notes)]);
        setAuthState("ready");
      } catch (cause) {
        if (!active) return;
        setAuthState("unconfigured");
        setError(cause instanceof Error ? cause.message : "The live candidate dashboard could not load.");
      }
    })();

    return () => { active = false; };
  }, []);

  const actions = [
    ...(profilePercent === null || profilePercent < 100 ? [{ title: "Complete your candidate profile and consent", description: "Save your details to the real Supabase profile service.", href: "/candidate/profile" }] : []),
    ...(identityStatus !== "VERIFIED" ? [{ title: "Resolve candidate identity status", description: "Protected services remain restricted until an authorised reviewer verifies the correct candidate link.", href: "/candidate/identity-review" }] : []),
    ...(applicationCount === 0 ? [{ title: "Start an application draft", description: "Create a preparation record and review the next steps before submitting anywhere.", href: "/candidate/applications" }] : []),
    ...(documentCount === 0 && identityStatus === "VERIFIED" ? [{ title: "Add your first supporting document", description: "Use the private Document Vault for PDF, JPEG or PNG files.", href: "/candidate/documents" }] : []),
    ...(matchCount === 0 && identityStatus === "VERIFIED" ? [{ title: "Review verified opportunity matches", description: "Only use openings that meet official-source and freshness checks.", href: "/candidate/opportunity-matches" }] : [])
  ];

  return (
    <main className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-2xl border border-slate-800 bg-slate-950 p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-300">KINGSMEN PORTAL · LIVE CANDIDATE WORKSPACE</p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Your opportunity command centre</h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200 sm:text-base">Profile, application, document and opportunity status is requested from the authenticated Supabase services. Unavailable records are shown as unavailable, never substituted with demo activity.</p>
          </div>
          <a href="/logout" className="inline-flex min-h-10 items-center rounded-lg border border-slate-500 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800">Sign out</a>
        </div>
        {authState === "checking" && <p role="status" className="mt-5 rounded-xl border border-slate-700 bg-slate-900 p-4 text-sm text-slate-200">Checking your Supabase session and live candidate records…</p>}
        {authState === "signed-out" && <section className="mt-5 rounded-xl border border-amber-400/40 bg-slate-900 p-4"><p className="text-sm leading-6 text-slate-200">Sign in to load your private candidate workspace. No profile or application data is read from browser demo storage.</p><a className="mt-3 inline-flex rounded-lg bg-amber-300 px-4 py-2 text-sm font-bold text-slate-950" href="/login">Sign in</a></section>}
        {authState === "unconfigured" && <p role="alert" className="mt-5 rounded-xl border border-red-300/40 bg-slate-900 p-4 text-sm text-red-100">{error || "The live Supabase services are not configured."}</p>}
        {authState === "ready" && <div className="mt-5 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full border border-slate-600 px-3 py-1">Identity: {identityLabel(identityStatus)}</span>
          <span className="rounded-full border border-slate-600 px-3 py-1">Profile: {profilePercent === null ? "Not loaded" : profilePercent + "%"}</span>
          <span className="rounded-full border border-slate-600 px-3 py-1">Data source: Supabase services</span>
          {profileSavedAt && <span className="rounded-full border border-slate-600 px-3 py-1">Profile saved: {new Date(profileSavedAt).toLocaleDateString("en-ZA")}</span>}
        </div>}
        {authState === "ready" && <div className="mt-5 flex flex-wrap gap-3">
          <a className="inline-flex min-h-11 items-center justify-center rounded-lg bg-amber-300 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-200" href="/candidate/workbench">Open application workbench</a>
          <a className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-500 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800" href="/candidate/opportunity-matches">Explore opportunities</a>
          <button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-500 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">Refresh live status</button>
        </div>}
      </header>

      {authState === "ready" && <section aria-label="Live workspace summary" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Profile completion", value: profilePercent === null ? "—" : profilePercent + "%", detail: "Saved Supabase profile state" },
          { label: "Application records", value: applicationCount === null ? "—" : String(applicationCount), detail: "Preparation trackers and parent applications" },
          { label: "Private documents", value: documentCount === null ? "Restricted" : String(documentCount), detail: "Private Vault service response" },
          { label: "Verified matches", value: matchCount === null ? "Restricted" : String(matchCount), detail: "Personalised source-backed matches" }
        ].map(item => <article key={item.label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-600">{item.label}</p><p className="mt-2 text-3xl font-black text-slate-950">{item.value}</p><p className="mt-2 text-xs leading-5 text-slate-500">{item.detail}</p></article>)}
      </section>}

      {authState === "ready" && <section aria-labelledby="next-actions" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 id="next-actions" className="text-xl font-bold text-slate-950">Your next actions</h2><p className="mt-1 text-sm text-slate-600">Prioritised from the current server response, not a sample activity feed.</p></div></div>
        {actions.length === 0 ? <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">No immediate profile or identity actions were inferred from the records returned. Check the application workspace for the latest next steps.</p> :
          <div className="mt-4 grid gap-3 md:grid-cols-2">{actions.map(action => <article key={action.title} className="rounded-xl border border-slate-200 p-4"><h3 className="font-semibold text-slate-950">{action.title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{action.description}</p><a href={action.href} className="mt-3 inline-flex text-sm font-bold text-slate-900 underline underline-offset-4">{action.href === "/candidate/identity-review" ? "Review identity →" : "Continue →"}</a></article>)}</div>}
      </section>}

      {authState === "ready" && <section className="grid gap-5 lg:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-xl font-bold text-slate-950">Recorded upcoming deadlines</h2>
          <p className="mt-1 text-sm text-slate-600">Only dated items already present in the returned application data are shown here.</p>
          {deadlines.length === 0 ? <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">No future deadlines are currently recorded in your application workspace. Confirm dates directly with the official provider before relying on them.</p> :
            <ul className="mt-4 space-y-3">{deadlines.map((item, i) => <li key={item.title + item.timestamp} className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-4"><span className="text-sm font-semibold text-slate-900">{item.title}</span><time dateTime={new Date(item.timestamp).toISOString()} className="shrink-0 text-sm text-slate-600">{item.date}</time></li>)}</ul>}
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-xl font-bold text-slate-950">Service availability</h2>
          {serviceNotes.length === 0 ? <p className="mt-3 rounded-xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">The dashboard did not detect a service error on the endpoints checked. This is not a release-readiness or cross-account isolation certificate.</p> :
            <ul className="mt-3 space-y-2">{serviceNotes.map(note => <li key={note} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950">{note}</li>)}</ul>}
          <p className="mt-4 text-xs leading-5 text-slate-500">A missing/denied response is kept distinct from a verified empty result. Protected services require the correct identity state.</p>
        </article>
      </section>}

      <section aria-labelledby="pathways-heading">
        <div className="mb-4"><h2 id="pathways-heading" className="text-xl font-bold text-slate-950">All six pathways</h2><p className="mt-1 text-sm text-slate-600">Pathway access is universal. Current openings and eligibility still require evidence-based verification.</p></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{pathways.map(([code, label, description]) => <article key={code} data-gate={code} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start gap-3"><span aria-hidden="true" className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500" /><div><h3 className="font-semibold text-slate-900">{label}</h3><p className="mt-2 text-sm leading-5 text-slate-600">{description}</p><p className="mt-3 text-xs font-medium text-slate-500">Available for discovery</p></div></div></article>)}</div>
      </section>

      <section aria-labelledby="workspace-heading">
        <h2 id="workspace-heading" className="text-xl font-bold text-slate-950">Your workspace</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{workspaceLinks.map(item => <article key={item.href} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="font-semibold text-slate-900">{item.title}</h3><p className="mt-2 flex-1 text-sm leading-5 text-slate-600">{item.description}</p><a className="mt-4 inline-flex min-h-10 items-center self-start rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800 hover:border-slate-500 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-500" href={item.href}>{item.action} <span aria-hidden="true" className="ml-2">→</span></a></article>)}</div>
      </section>

      <aside className="rounded-xl border border-amber-200 bg-amber-50 p-5" aria-labelledby="status-boundary-heading">
        <h2 id="status-boundary-heading" className="font-semibold text-slate-900">Application status and safety</h2>
        <p className="mt-2 text-sm leading-6 text-slate-700">This page requests live Supabase service responses; it does not claim that a profile has been saved, an opportunity is currently open, a provider has received an application, or a payment has settled. Provider receipt and outcomes require provider-origin evidence. No admission, funding, placement, employment, or success is guaranteed.</p>
      </aside>
    </main>
  );
}
