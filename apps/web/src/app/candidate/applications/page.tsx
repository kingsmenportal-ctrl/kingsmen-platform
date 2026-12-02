"use client";

import { useCallback, useEffect, useState } from "react";

const SESSION_KEY = "sb-euhubhhnumtibbyufghm-auth-token";
type Target = {
  id: string;
  target_key: string;
  pathway_type: string;
  provider_name: string;
  programme_or_role: string;
  planning_status: string;
  source_confidence: string;
  application_id: string | null;
  created_at: string;
  updated_at: string;
};
type AppEvent = { id: string; event_type: string; details: Record<string, unknown>; created_at: string };
type CaoChoice = { choice_number: number; institution_name: string; programme_name: string; cao_programme_code: string; source_url: string };
type ResponseBody = { ok?: boolean; code?: string; error?: string; message?: string; targets?: Target[]; events?: AppEvent[]; target?: Target; application_ref?: string; status?: string; provider_submission_sent?: boolean };
const PATHWAY_LABELS: Record<string, string> = {
  HIGHER_EDUCATION: "Higher Education", TVET: "TVET", SETA_LEARNERSHIP: "SETA programmes and learnerships",
  INTERNSHIP: "Internships", APPRENTICESHIP: "Apprenticeships", EMPLOYMENT: "Employment"
};
function getToken(): string | null {
  try {
    const value = window.localStorage.getItem(SESSION_KEY);
    if (!value) return null;
    const session = JSON.parse(value);
    return typeof session.access_token === "string" ? session.access_token : null;
  } catch { return null; }
}

export default function CandidateApplicationsPage() {
  const [targets, setTargets] = useState<Target[]>([]);
  const [events, setEvents] = useState<AppEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [caoParentId, setCaoParentId] = useState<string | null>(null);
  const [caoChoices, setCaoChoices] = useState<CaoChoice[]>([]);
  const [caoBusy, setCaoBusy] = useState(false);
  const [caoMessage, setCaoMessage] = useState("");

  const request = useCallback(async (action: "list_targets" | "list_events", extra?: Record<string, unknown>): Promise<ResponseBody> => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const token = getToken();
    if (!url || !key) throw new Error("Kingsmen application service is not configured.");
    if (!token) throw new Error("Sign in to Kingsmen first.");
    const response = await fetch(`${url}/functions/v1/candidate-master-applications`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
      cache: "no-store"
    });
    const body = await response.json().catch(() => ({})) as ResponseBody;
    if (!response.ok || body.ok === false) {
      if (response.status === 401) window.localStorage.removeItem(SESSION_KEY);
      throw new Error(body.error || body.message || body.code || `Application request failed (${response.status}).`);
    }
    return body;
  }, []);

  const reload = useCallback(async (quiet = false) => {
    setLoading(true); setError(""); if (!quiet) setNotice("");
    try {
      const [targetResult, eventResult] = await Promise.all([request("list_targets"), request("list_events")]);
      setTargets(targetResult.targets ?? []);
      setEvents(eventResult.events ?? []);
      if (quiet) setNotice("Application plan refreshed from Kingsmen.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load your application plan."); }
    finally { setLoading(false); }
  }, [request]);

  useEffect(() => { void reload(); }, [reload]);

  async function loadCaoChoices(target: Target) {
    if (!target.application_id) return;
    setCaoBusy(true); setCaoMessage(""); setError("");
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const token = getToken();
      if (!url || !key || !token) throw new Error("Sign in to Kingsmen and retry.");
      const response = await fetch(`${url}/rest/v1/rpc/get_candidate_cao_choices`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_application_id: target.application_id }),
        cache: "no-store"
      });
      const body = await response.json().catch(() => ({})) as { ok?: boolean; choices?: Array<Partial<CaoChoice>>; message?: string; details?: string; hint?: string };
      if (!response.ok || body.ok === false) throw new Error(body.message || body.details || "CAO choices are available only for a verified CAO parent application owned by this candidate.");
      const loaded = (body.choices ?? []).map((choice, index) => ({
        choice_number: index + 1,
        institution_name: String(choice.institution_name ?? ""),
        programme_name: String(choice.programme_name ?? ""),
        cao_programme_code: String(choice.cao_programme_code ?? ""),
        source_url: String(choice.source_url ?? "")
      }));
      setCaoChoices(loaded.length ? loaded : [{ choice_number: 1, institution_name: "", programme_name: "", cao_programme_code: "", source_url: "" }]);
      setCaoParentId(target.application_id);
      setCaoMessage("CAO programme choices are draft child records under this Kingsmen parent application. They do not submit anything to CAO.");
    } catch (e) {
      setCaoParentId(null); setCaoChoices([]);
      setCaoMessage(e instanceof Error ? e.message : "CAO choices could not be loaded.");
    } finally { setCaoBusy(false); }
  }

  function updateCaoChoice(index: number, key: Exclude<keyof CaoChoice, "choice_number">, value: string) {
    setCaoChoices(current => current.map((choice, i) => i === index ? { ...choice, [key]: value } : choice));
  }
  function addCaoChoice() {
    setCaoChoices(current => current.length >= 6 ? current : [...current, { choice_number: current.length + 1, institution_name: "", programme_name: "", cao_programme_code: "", source_url: "" }]);
  }
  async function saveCaoChoices() {
    if (!caoParentId) return;
    const filled = caoChoices.filter(choice => choice.institution_name.trim() || choice.programme_name.trim());
    if (filled.length < 1 || filled.length > 6 || filled.some(choice => !choice.institution_name.trim() || !choice.programme_name.trim())) {
      setCaoMessage("Enter both institution and programme for each choice. Provide between one and six complete choices.");
      return;
    }
    setCaoBusy(true); setCaoMessage(""); setError("");
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const token = getToken();
      if (!url || !key || !token) throw new Error("Sign in to Kingsmen and retry.");
      const p_choices = filled.map((choice, index) => ({
        choice_number: index + 1,
        institution_name: choice.institution_name.trim(),
        programme_name: choice.programme_name.trim(),
        cao_programme_code: choice.cao_programme_code.trim(),
        source_url: choice.source_url.trim()
      }));
      const response = await fetch(`${url}/rest/v1/rpc/save_candidate_cao_choices`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_application_id: caoParentId, p_choices }),
        cache: "no-store"
      });
      const body = await response.json().catch(() => ({})) as { ok?: boolean; choices?: Array<Partial<CaoChoice>>; message?: string; details?: string };
      if (!response.ok || body.ok === false) throw new Error(body.message || body.details || "CAO programme choices could not be saved.");
      setCaoChoices((body.choices ?? p_choices).map((choice, index) => ({
        choice_number: index + 1,
        institution_name: String(choice.institution_name ?? ""),
        programme_name: String(choice.programme_name ?? ""),
        cao_programme_code: String(choice.cao_programme_code ?? ""),
        source_url: String(choice.source_url ?? "")
      })));
      setCaoMessage("CAO choices saved as draft child records in Kingsmen. No provider submission was sent.");
      await reload(true);
    } catch (e) { setCaoMessage(e instanceof Error ? e.message : "CAO programme choices could not be saved."); }
    finally { setCaoBusy(false); }
  }

  async function prepareDraft(target: Target) {
    setWorking(target.target_key); setError(""); setNotice("");
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const token = getToken();
      if (!url || !key || !token) throw new Error("Sign in to Kingsmen and retry.");
      const response = await fetch(`${url}/rest/v1/rpc/prepare_candidate_application_from_master_target`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_target_key: target.target_key }),
        cache: "no-store"
      });
      const body = await response.json().catch(() => ({})) as ResponseBody;
      if (!response.ok || body.ok === false) throw new Error(body.message || body.error || body.code || `Draft preparation failed (${response.status}).`);
      if (body.provider_submission_sent === true) throw new Error("Unexpected submission flag. Stop and contact Kingsmen support.");
      setNotice(body.application_ref
        ? `Kingsmen application draft ${body.application_ref} is ready. No provider submission was sent.`
        : "Kingsmen processed the draft request. No provider submission was sent.");
      await reload(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Application draft could not be prepared."); }
    finally { setWorking(null); }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <header className="rounded-3xl border border-slate-200 bg-white p-6">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-700">Kingsmen · Application engine</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">My applications</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">Manage your Kingsmen application plan, prepare application drafts and review the activity history. A saved target or prepared draft is not a provider submission. Provider submission requires its own authorised action and evidence.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={() => void reload(true)} disabled={loading || working !== null} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{loading ? "Refreshing…" : "Refresh application plan"}</button>
          <a href="/candidate/opportunity-matches" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800">Find verified opportunities</a>
          <a href="/candidate/profile" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800">My profile</a>
          <a href="/candidate/login" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800">Sign in / register</a>
        </div>
      </header>

      {error ? <section role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><h2 className="font-bold">Application engine response</h2><p className="mt-1">{error}</p>{error.toLowerCase().includes("identity") || error.toLowerCase().includes("verified") ? <p className="mt-2">Your profile may be saved while identity review is pending. Application planning requires a verified candidate identity and active consent; do not create a second account to bypass review.</p> : null}</section> : null}
      {notice ? <section role="status" className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">{notice}</section> : null}

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-xl font-bold text-slate-950">Saved application targets</h2><p className="mt-1 text-sm text-slate-600">Targets come from currently verified Kingsmen opportunity matches.</p></div><p className="text-sm font-semibold text-slate-700">{targets.length} target(s)</p></div>
        {loading ? <p className="rounded-2xl border p-5 text-sm text-slate-600">Loading application plan…</p> : targets.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6"><h3 className="font-bold text-slate-900">No saved targets yet</h3><p className="mt-2 text-sm leading-6 text-slate-600">Open verified opportunity matches and save an eligible match to your application plan. Only current official-source evidence, confirmed deadlines and supported pathways qualify.</p><a href="/candidate/opportunity-matches" className="mt-4 inline-flex rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white">Browse verified matches</a></div> : <div className="grid gap-4 md:grid-cols-2">
          {targets.map(target => <article key={target.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap gap-2"><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{PATHWAY_LABELS[target.pathway_type] ?? target.pathway_type}</span><span className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600">{target.planning_status}</span></div>
            <h3 className="text-lg font-bold text-slate-950">{target.programme_or_role}</h3><p className="text-sm text-slate-600">{target.provider_name}</p>
            <p className="break-all text-xs text-slate-500">Target key: {target.target_key}</p>
            <p className="text-xs text-slate-500">Saved {new Date(target.created_at).toLocaleString()} · source confidence: {target.source_confidence}</p>
            {target.application_id ? <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">A Kingsmen application record is linked. Review the status history below; this does not establish provider receipt.</p> : <button type="button" disabled={working !== null} onClick={() => void prepareDraft(target)} className="rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{working === target.target_key ? "Preparing draft…" : "Prepare Kingsmen application draft"}</button>}
            {target.application_id && target.pathway_type === "HIGHER_EDUCATION" ? <button type="button" disabled={caoBusy} onClick={() => void loadCaoChoices(target)} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-800 disabled:opacity-50">{caoBusy ? "Loading CAO choices…" : "Manage CAO programme choices"}</button> : null}
            {caoParentId === target.application_id && target.application_id ? <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <h4 className="font-bold text-slate-900">CAO parent application · programme choices</h4>
              <p className="text-xs leading-5 text-slate-700">Add up to six ranked child choices. Institution and programme are candidate-entered draft details; Kingsmen does not mark them verified or submit them to CAO.</p>
              {caoChoices.map((choice, index) => <fieldset key={index} className="space-y-2 rounded-xl border border-amber-200 bg-white p-3">
                <legend className="px-1 text-sm font-bold text-slate-800">Choice {index + 1}</legend>
                <label className="block text-xs font-semibold text-slate-700">Institution
                  <input maxLength={180} value={choice.institution_name} onChange={e => updateCaoChoice(index, "institution_name", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
                </label>
                <label className="block text-xs font-semibold text-slate-700">Programme
                  <input maxLength={240} value={choice.programme_name} onChange={e => updateCaoChoice(index, "programme_name", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
                </label>
                <label className="block text-xs font-semibold text-slate-700">CAO programme code (optional)
                  <input maxLength={80} value={choice.cao_programme_code} onChange={e => updateCaoChoice(index, "cao_programme_code", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
                </label>
                <label className="block text-xs font-semibold text-slate-700">Official programme URL (optional)
                  <input type="url" maxLength={1000} value={choice.source_url} onChange={e => updateCaoChoice(index, "source_url", e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" placeholder="https://…" />
                </label>
              </fieldset>)}
              <div className="flex flex-wrap gap-2"><button type="button" disabled={caoBusy || caoChoices.length >= 6} onClick={addCaoChoice} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">Add choice</button><button type="button" disabled={caoBusy} onClick={() => void saveCaoChoices()} className="rounded-lg bg-slate-950 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{caoBusy ? "Saving…" : "Save CAO choices"}</button></div>
              {caoMessage ? <p role="status" className="text-sm leading-5 text-slate-700">{caoMessage}</p> : null}
            </section> : null}

          </article>)}
        </div>}
      </section>

      <section className="space-y-3">
        <div><h2 className="text-xl font-bold text-slate-950">Application activity</h2><p className="mt-1 text-sm text-slate-600">An auditable history of planning and application events.</p></div>
        {events.length === 0 ? <p className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">No application events are available for this verified identity yet.</p> : <ol className="space-y-3">{events.map(event => <li key={event.id} className="rounded-2xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-900">{event.event_type.replaceAll("_", " ")}</h3><time className="text-xs text-slate-500">{new Date(event.created_at).toLocaleString()}</time></div><p className="mt-2 text-sm text-slate-600">{typeof event.details?.message === "string" ? event.details.message : "Recorded in Kingsmen's application history."}</p><p className="mt-1 text-xs text-slate-500">Provider submission sent: {event.details?.provider_submission_sent === true ? "Recorded by a separate authorised workflow" : "No"}</p></li>)}</ol>}
      </section>
      <footer className="rounded-2xl bg-slate-50 p-4 text-xs leading-5 text-slate-600">Kingsmen distinguishes preparation, candidate-reported submission, provider-confirmed receipt and provider-issued outcomes. No status is promoted without the required evidence.</footer>
    </main>
  );
}
