"use client";

import { useMemo, useState } from "react";

const PATHWAYS = [
  ["HIGHER_EDUCATION", "Higher education"],
  ["TVET", "TVET"],
  ["SETA_LEARNERSHIPS", "SETA / learnerships"],
  ["INTERNSHIPS", "Internships"],
  ["APPRENTICESHIPS", "Apprenticeships"],
  ["EMPLOYMENT", "Employment"]
] as const;

type Opportunity = {
  match_ref: string;
  title: string;
  provider: string;
  sector: string;
  pathways: string[];
  location?: string | null;
  official_link: string;
  match_score: number;
  source_checked_at: string;
  source_evidence: string[];
  deadline: { closes_at?: string; timezone?: string; evidence?: string[]; status?: string; message?: string };
  eligibility: { status: string; rules: string };
  recommendation_summary: string;
};

type Feed = { status: string; count?: number; opportunities?: Opportunity[]; message?: string; empty_reason?: string };
type ApplicationPathway = "HIGHER_EDUCATION" | "TVET" | "SETA_LEARNERSHIP" | "INTERNSHIP" | "APPRENTICESHIP" | "EMPLOYMENT";
const PATHWAY_CANONICAL: Record<string, ApplicationPathway> = {
  HIGHER_EDUCATION: "HIGHER_EDUCATION", TVET: "TVET", SETA_LEARNERSHIP: "SETA_LEARNERSHIP", SETA_LEARNERSHIPS: "SETA_LEARNERSHIP",
  INTERNSHIP: "INTERNSHIP", INTERNSHIPS: "INTERNSHIP", APPRENTICESHIP: "APPRENTICESHIP", APPRENTICESHIPS: "APPRENTICESHIP", EMPLOYMENT: "EMPLOYMENT"
};
const PATHWAY_LABEL_BY_CANONICAL: Record<ApplicationPathway, string> = {
  HIGHER_EDUCATION: "Higher Education", TVET: "TVET", SETA_LEARNERSHIP: "SETA programmes and learnerships",
  INTERNSHIP: "Internships", APPRENTICESHIP: "Apprenticeships", EMPLOYMENT: "Employment"
};

function getAccessToken(): string | null {
  try {
    const stored = window.localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token");
    if (!stored) return null;
    const parsed = JSON.parse(stored);
    return typeof parsed.access_token === "string" ? parsed.access_token : null;
  } catch { return null; }
}

export default function CandidateOpportunityMatchesPage() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [pathway, setPathway] = useState("ALL");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [savingMatch, setSavingMatch] = useState<string | null>(null);
  const [saveMessages, setSaveMessages] = useState<Record<string, string>>({});
  const [selectedPathways, setSelectedPathways] = useState<Record<string, ApplicationPathway>>({});

  async function loadMatches() {
    setLoading(true);
    setError("");
    setFeed(null);
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const token = getAccessToken();
      if (!url || !anonKey) throw new Error("Candidate matching is not configured for this deployment.");
      if (!token) throw new Error("Please sign in first. Your authenticated session was not found in this browser.");
      const response = await fetch(`${url.replace(/\/$/, "")}/functions/v1/n15-candidate-opportunities`, {
        method: "GET",
        headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
        cache: "no-store"
      });
      const body = await response.json();
      if (!response.ok) {
        if (response.status === 403 && body.status === "IDENTITY_REVIEW_REQUIRED") {
          setFeed(body);
          return;
        }
        throw new Error(body.message || body.reason || body.status || `Request failed (${response.status})`);
      }
      setFeed(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load verified opportunities.");
    } finally {
      setLoading(false);
    }
  }

  const opportunities = useMemo(() => (feed?.opportunities ?? []).filter(item =>
    pathway === "ALL" || item.pathways.includes(pathway)
  ), [feed, pathway]);

  async function saveToApplicationPlan(item: Opportunity) {
    const pathwayType = selectedPathways[item.match_ref] ?? item.pathways.map(value => PATHWAY_CANONICAL[value]).find(Boolean);
    if (!pathwayType) {
      setSaveMessages(current => ({ ...current, [item.match_ref]: "No supported Kingsmen pathway is available for this match." }));
      return;
    }
    setSavingMatch(item.match_ref);
    setSaveMessages(current => ({ ...current, [item.match_ref]: "" }));
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\\/$/, "");
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const token = getAccessToken();
      if (!url || !anonKey) throw new Error("Kingsmen application service is not configured.");
      if (!token) throw new Error("Sign in to Kingsmen before saving an application target.");
      const response = await fetch(`${url}/functions/v1/candidate-master-applications`, {
        method: "POST",
        headers: { apikey: anonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create_draft", matchRef: item.match_ref, pathwayType }),
        cache: "no-store"
      });
      const body = await response.json().catch(() => ({})) as { ok?: boolean; code?: string; error?: string; message?: string; created?: boolean; target?: { target_key?: string }; provider_submission_sent?: boolean };
      if (!response.ok || body.ok === false) throw new Error(body.error || body.message || body.code || `Application plan save failed (${response.status}).`);
      if (body.provider_submission_sent === true) throw new Error("Unexpected provider-submission flag. Stop and contact Kingsmen support.");
      setSaveMessages(current => ({ ...current, [item.match_ref]: body.created
        ? "Saved to your Kingsmen application plan. No application was sent to the provider."
        : "This target is already in your Kingsmen application plan. No provider submission was sent." }));
    } catch (e) {
      setSaveMessages(current => ({ ...current, [item.match_ref]: e instanceof Error ? e.message : "Could not save this application target." }));
    } finally {
      setSavingMatch(null);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <header className="rounded-3xl border border-slate-200 bg-white p-6">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Kingsmen · N15</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">Opportunity matches</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
          Review opportunities matched to your authorised Kingsmen identity. Only human-approved matches with current official-source evidence can appear here. A match is not an eligibility decision, application submission or promise of acceptance.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={loadMatches} disabled={loading}
            className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">
            {loading ? "Checking verified matches…" : "Load my verified matches"}
          </button>
          <a href="/candidate/dashboard" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800">Candidate dashboard</a>
        </div>
      </header>

      {error && <section role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">{error}</section>}
      {feed?.status === "IDENTITY_REVIEW_REQUIRED" && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <h2 className="font-bold text-amber-950">Identity review required</h2>
          <p className="mt-2 text-sm text-amber-900">{feed.message}</p>
        </section>
      )}

      {feed?.status === "OK" && (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-700"><strong>{feed.count ?? 0}</strong> verified match(es) currently pass all publication gates.</p>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                Pathway
                <select value={pathway} onChange={e => setPathway(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                  <option value="ALL">All six pathways</option>
                  {PATHWAYS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
          </section>

          {opportunities.length === 0 ? (
            <section className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
              <h2 className="font-bold text-slate-900">No matches cleared the current verification gates</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{feed.empty_reason || "No verified matches are available for this pathway yet."} Kingsmen will not substitute stale or unreviewed listings to fill this page.</p>
            </section>
          ) : (
            <section className="grid gap-4 md:grid-cols-2">
              {opportunities.map(item => (
                <article key={item.match_ref} className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap gap-2">
                    {item.pathways.map(p => <span key={p} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{PATHWAYS.find(x => x[0] === p)?.[1] ?? p}</span>)}
                  </div>
                  <h2 className="mt-3 text-xl font-bold text-slate-950">{item.title}</h2>
                  <p className="mt-1 text-sm text-slate-600">{item.provider}{item.location ? ` · ${item.location}` : ""}</p>
                  <p className="mt-3 text-sm text-slate-700">{item.recommendation_summary}</p>
                  <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
                    <div><dt className="inline font-semibold text-slate-800">Source checked: </dt><dd className="inline text-slate-600">{new Date(item.source_checked_at).toLocaleString()}</dd></div>
                    <div><dt className="inline font-semibold text-slate-800">Deadline: </dt><dd className="inline text-slate-600">{item.deadline.closes_at ? new Date(item.deadline.closes_at).toLocaleString() : item.deadline.message || "Not verified — check the official page."}</dd></div>
                    <div><dt className="inline font-semibold text-slate-800">Eligibility: </dt><dd className="inline text-slate-600">Requires candidate-specific review; not guaranteed.</dd></div>
                  </dl>
                  {item.pathways.some(value => Boolean(PATHWAY_CANONICAL[value])) ? <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <label className="block text-sm font-semibold text-slate-800">Save to application plan under
                      <select value={selectedPathways[item.match_ref] ?? item.pathways.map(value => PATHWAY_CANONICAL[value]).find(Boolean) ?? ""} onChange={e => setSelectedPathways(current => ({ ...current, [item.match_ref]: e.target.value as ApplicationPathway }))} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                        {item.pathways.filter(value => Boolean(PATHWAY_CANONICAL[value])).map(value => <option key={value} value={PATHWAY_CANONICAL[value]}>{PATHWAY_LABEL_BY_CANONICAL[PATHWAY_CANONICAL[value]] ?? value}</option>)}
                      </select>
                    </label>
                    <button type="button" disabled={savingMatch !== null} onClick={() => void saveToApplicationPlan(item)} className="rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{savingMatch === item.match_ref ? "Saving target…" : "Save to Kingsmen application plan"}</button>
                    {saveMessages[item.match_ref] ? <p role="status" className="text-sm leading-5 text-slate-700">{saveMessages[item.match_ref]}</p> : null}
                    <p className="text-xs leading-5 text-slate-500">This saves a planning target only. Preparing an application draft is a separate step; no provider submission occurs here.</p>
                  </div> : null}
                  <a href={item.official_link} target="_blank" rel="noopener noreferrer"
                    className="mt-5 inline-flex rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white">Open official opportunity ↗</a>
                </article>
              ))}
            </section>
          )}
        </>
      )}

      <footer className="rounded-2xl bg-slate-50 p-4 text-xs leading-5 text-slate-600">
        Freshness is checked at read time. If a source is stale, the opportunity is withheld. Candidate-reported submission, provider-confirmed receipt and provider-issued outcome remain separate events.
      </footer>
    </main>
  );
}
