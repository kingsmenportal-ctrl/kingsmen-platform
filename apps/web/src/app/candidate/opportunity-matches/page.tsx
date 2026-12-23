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

type PublicOpportunity = {
  programme_ref: string;
  title: string;
  provider: string;
  sector: string;
  pathway: string;
  location?: string | null;
  official_source_url: string;
  source_checked_at: string;
  source_evidence: string[];
  supporting_links: string[];
  application_guidance: string;
  deadline: { closes_at: string; timezone: string; date_only: boolean; evidence: string[] };
  eligibility_rules: { type: string; text: string; evidence: string[] }[];
};
type PublicFeed = { status: string; count?: number; opportunities?: PublicOpportunity[]; message?: string; empty_reason?: string };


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
  const [catalogFeed, setCatalogFeed] = useState<PublicFeed | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");

  const [pathway, setPathway] = useState("ALL");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [savingRef, setSavingRef] = useState<string | null>(null);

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

  async function loadPublicCatalog() {
    setCatalogLoading(true);
    setCatalogError("");
    setCatalogFeed(null);
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const token = getAccessToken();
      if (!url || !anonKey) throw new Error("Kingsmen's public opportunity service is not configured for this deployment.");
      if (!token) throw new Error("Sign in to browse current verified openings. Public catalogue data is available only to authenticated portal users.");
      const response = await fetch(`${url.replace(/\\/$/, "")}/functions/v1/n15-public-opportunity-catalog`, {
        method: "GET",
        headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
        cache: "no-store"
      });
      const body: PublicFeed = await response.json().catch(() => ({ status: "ERROR" }));
      if (!response.ok || body.status !== "OK") {
        throw new Error(body.message || `The verified opportunity catalogue request failed (${response.status}).`);
      }
      setCatalogFeed(body);
    } catch (e) {
      setCatalogError(e instanceof Error ? e.message : "Unable to load verified official opportunities.");
    } finally {
      setCatalogLoading(false);
    }
  }

  async function saveOpportunity(item: Opportunity) {
    setError("");
    setSaveMessage("");
    setSavingRef(item.match_ref);
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const token = getAccessToken();
      if (!url || !anonKey) throw new Error("Saving is not configured for this deployment.");
      if (!token) throw new Error("Sign in before saving an opportunity.");
      const response = await fetch(url.replace(/\/+$/, "") + "/functions/v1/candidate-save-verified-opportunity", {
        method: "POST",
        headers: { apikey: anonKey, Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", match_ref: item.match_ref, pathway_type: item.pathways[0] })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body.ok !== true) {
        const code = typeof body.code === "string" ? body.code : "";
        const message = typeof body.error === "string" ? body.error : typeof body.message === "string" ? body.message : "Save failed (" + response.status + ").";
        throw new Error(code ? message + " [" + code + "]" : message);
      }
      setSaveMessage(typeof body.message === "string" ? body.message : "Saved item to your Kingsmen application workspace: " + item.title);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this opportunity.");
    } finally {
      setSavingRef(null);
    }
  }
  const opportunities = useMemo(() => (feed?.opportunities ?? []).filter(item =>
    pathway === "ALL" || item.pathways.includes(pathway)
  ), [feed, pathway]);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <header className="rounded-3xl border border-slate-200 bg-white p-6">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Kingsmen · N15</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">Opportunity matches</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
          Browse current opportunities backed by fresh official-source evidence, then load your personalised matches when your Kingsmen identity is verified. General listings are not a personal eligibility decision. Viewing an advert does not create or submit an application.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={loadPublicCatalog} disabled={catalogLoading}
            className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">
            {catalogLoading ? "Checking official openings…" : "Browse current official openings"}
          </button>
          <button type="button" onClick={loadMatches} disabled={loading}
            className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-900 disabled:opacity-50">
            {loading ? "Checking verified matches…" : "Load my verified matches"}
          </button>
          <a href="/candidate/dashboard" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800">Candidate dashboard</a>
        </div>
      </header>

      {catalogError && <section role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">{catalogError}</section>}
      {catalogFeed?.status === "OK" && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-xl font-black text-slate-950">Current official opportunities</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {catalogFeed.count ?? 0} opening(s) currently pass Kingsmen's source, deadline, eligibility and freshness checks. These are general listings, not personalised matches.
            </p>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Source records are refreshed on a 24-hour freshness window. Always read the original advert. Eligibility is not guaranteed, and Kingsmen does not submit a provider application from this page.
            </p>
          </div>
          {(catalogFeed.opportunities ?? []).length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
              <h3 className="font-bold text-slate-900">No currently publishable openings</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{catalogFeed.empty_reason || "No listings currently pass every publication gate. Unverified directory entries are not substituted."}</p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {(catalogFeed.opportunities ?? []).map(item => (
                <article key={item.programme_ref} className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                      {PATHWAYS.find(x => x[0] === item.pathway)?.[1] ?? item.pathway}
                    </span>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">Official source checked</span>
                  </div>
                  <h3 className="mt-3 text-lg font-bold text-slate-950">{item.title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{item.provider}{item.location ? ` · ${item.location}` : ""}</p>
                  <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
                    <div>
                      <dt className="inline font-semibold text-slate-800">Closing date: </dt>
                      <dd className="inline text-slate-600">
                        {item.deadline.date_only
                          ? new Date(item.deadline.closes_at).toLocaleDateString("en-ZA", { timeZone: item.deadline.timezone || "Africa/Johannesburg", dateStyle: "long" }) + " (time not stated in advert)"
                          : new Date(item.deadline.closes_at).toLocaleString("en-ZA", { timeZone: item.deadline.timezone || "Africa/Johannesburg", dateStyle: "long", timeStyle: "short" })}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold text-slate-800">Source checked: </dt>
                      <dd className="inline text-slate-600">{new Date(item.source_checked_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}</dd>
                    </div>
                  </dl>
                  <div className="mt-4">
                    <h4 className="text-sm font-bold text-slate-900">Published eligibility notes</h4>
                    <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-700">
                      {item.eligibility_rules.map((rule, index) => <li key={`${item.programme_ref}-${index}`}>{rule.text}</li>)}
                    </ul>
                  </div>
                  <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">{item.application_guidance}</p>
                  <a href={item.official_source_url} target="_blank" rel="noopener noreferrer"
                    className="mt-4 inline-flex rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white">
                    Open official advert ↗
                  </a>
                  <p className="mt-3 text-xs leading-5 text-slate-500">
                    Kingsmen has not assessed your personal eligibility. Viewing this listing does not create, submit or confirm an application.
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      {saveMessage && <section role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{saveMessage} <a className="font-bold underline" href="/candidate/saved-opportunities">View saved items</a></section>}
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
                  <div className="mt-5 flex flex-wrap gap-3">
                    <a href={item.official_link} target="_blank" rel="noopener noreferrer"
                      className="inline-flex rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white">Open official opportunity ↗</a>
                    <button type="button" onClick={() => void saveOpportunity(item)} disabled={savingRef === item.match_ref}
                      className="inline-flex rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-slate-900 disabled:opacity-50">
                      {savingRef === item.match_ref ? "Saving…" : "Save opportunity"}
                    </button>
                  </div>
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
