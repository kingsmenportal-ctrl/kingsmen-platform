"use client";

import { useEffect, useState, type FormEvent } from "react";

type Profile = {
  province?: string | null;
  city?: string | null;
  highest_grade?: string | null;
  qualification_summary?: Record<string, unknown> | null;
  work_summary?: Record<string, unknown> | null;
  profile_confidence?: string;
  reviewed_by_operator?: boolean;
  reviewed_at?: string | null;
  updated_at?: string;
};
type Candidate = { display_name: string; email: string; phone?: string | null; public_ref: string };
type ProfileResponse = { status: string; candidate?: Candidate; profile?: Profile | null; message?: string };

function getAccessToken(): string | null {
  try {
    const stored = window.localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token");
    if (!stored) return null;
    const parsed = JSON.parse(stored);
    return typeof parsed.access_token === "string" ? parsed.access_token : null;
  } catch { return null; }
}
const initial = { province: "", city: "", highest_grade: "", qualification_summary: "", work_summary: "" };
const grades = ["Not specified", "Below Grade 9", "Grade 9", "Grade 10", "Grade 11", "Grade 12", "N1", "N2", "N3", "N4", "N5", "N6", "Certificate", "Diploma", "Degree", "Postgraduate", "Other"];

export default function CandidateProfilePage() {
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [fields, setFields] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function request(method: "GET" | "PUT", payload?: Record<string, unknown>): Promise<ProfileResponse> {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const token = getAccessToken();
    if (!url || !anonKey) throw new Error("Kingsmen profile service is not configured for this deployment.");
    if (!token) throw new Error("Sign in to Kingsmen before opening your profile.");
    const response = await fetch(`${url.replace(/\/$/, "")}/functions/v1/candidate-profile-self-service`, {
      method,
      headers: { apikey: anonKey, Authorization: `Bearer ${token}`, ...(payload ? { "Content-Type": "application/json" } : {}) },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      cache: "no-store"
    });
    const body = await response.json() as ProfileResponse;
    if (!response.ok) throw new Error(body.message || body.status || `Profile request failed (${response.status})`);
    return body;
  }

  async function load() {
    setLoading(true); setError(""); setMessage("");
    try {
      const data = await request("GET");
      setCandidate(data.candidate ?? null);
      setFields({
        province: data.profile?.province ?? "",
        city: data.profile?.city ?? "",
        highest_grade: data.profile?.highest_grade ?? "",
        qualification_summary: JSON.stringify(data.profile?.qualification_summary ?? {}, null, 2),
        work_summary: JSON.stringify(data.profile?.work_summary ?? {}, null, 2)
      });
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load profile."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    let qualification: Record<string, unknown>, work: Record<string, unknown>;
    try {
      qualification = JSON.parse(fields.qualification_summary || "{}");
      work = JSON.parse(fields.work_summary || "{}");
      if (!qualification || typeof qualification !== "object" || Array.isArray(qualification)) throw new Error("Education summary must be a JSON object.");
      if (!work || typeof work !== "object" || Array.isArray(work)) throw new Error("Work summary must be a JSON object.");
    } catch (e) { setError(e instanceof Error ? e.message : "Education and work summaries must be valid JSON objects."); setSaving(false); return; }
    try {
      const result = await request("PUT", {
        province: fields.province,
        city: fields.city,
        highest_grade: fields.highest_grade,
        qualification_summary: qualification,
        work_summary: work
      });
      await load();
      setMessage(result.status === "SAVED" ? "Profile saved. Your changes are now stored in Kingsmen." : "Profile save completed.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save profile."); }
    finally { setSaving(false); }
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <header className="rounded-3xl border border-slate-200 bg-white p-6">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Kingsmen · Candidate workspace</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">My reusable profile</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">Maintain your location, education and work summary once and reuse them while preparing applications inside Kingsmen. Saving a profile does not submit an application or verify qualifications.</p>
        <nav className="mt-5 flex flex-wrap gap-3 text-sm font-semibold">
          <a className="rounded-xl border border-slate-300 px-4 py-2" href="/candidate/dashboard">Dashboard</a>
          <a className="rounded-xl border border-slate-300 px-4 py-2" href="/candidate/opportunity-matches">Opportunities</a>
          <a className="rounded-xl border border-slate-300 px-4 py-2" href="/candidate/applications">Applications</a>
        </nav>
      </header>
      {loading ? <p className="rounded-2xl border p-5 text-sm text-slate-600">Loading your saved profile…</p> : null}
      {error ? <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">{error}</div> : null}
      {message ? <div role="status" className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900">{message}</div> : null}
      {candidate ? <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
        <h2 className="font-bold text-slate-900">{candidate.display_name}</h2>
        <p className="mt-1 text-sm text-slate-600">{candidate.email} · Candidate reference {candidate.public_ref}</p>
        <p className="mt-2 text-xs text-slate-500">Identity and contact fields are read-only here. Changes requiring identity verification must go through authorised review.</p>
      </section> : null}
      <form onSubmit={save} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6">
        <fieldset disabled={loading || saving} className="space-y-5 disabled:opacity-60">
          <legend className="mb-3 text-lg font-bold text-slate-950">Profile details</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-800">Province
              <input value={fields.province} onChange={e => setFields(v => ({ ...v, province: e.target.value }))} maxLength={80} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="e.g. Gauteng" />
            </label>
            <label className="block text-sm font-semibold text-slate-800">City or town
              <input value={fields.city} onChange={e => setFields(v => ({ ...v, city: e.target.value }))} maxLength={100} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="e.g. Krugersdorp" />
            </label>
            <label className="block text-sm font-semibold text-slate-800 sm:col-span-2">Highest education level
              <select value={fields.highest_grade} onChange={e => setFields(v => ({ ...v, highest_grade: e.target.value }))} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 font-normal">
                <option value="">Choose if applicable</option>{grades.map(grade => <option key={grade} value={grade}>{grade}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-sm font-semibold text-slate-800">Education and qualifications (JSON object)
            <textarea value={fields.qualification_summary} onChange={e => setFields(v => ({ ...v, qualification_summary: e.target.value }))} rows={5} maxLength={8192} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-mono text-xs font-normal" spellCheck={false} />
            <span className="mt-1 block text-xs font-normal text-slate-500">Example: { "{\"subjects\":[\"English\",\"Mathematics\"],\"qualifications\":[]}" }</span>
          </label>
          <label className="block text-sm font-semibold text-slate-800">Work and experience summary (JSON object)
            <textarea value={fields.work_summary} onChange={e => setFields(v => ({ ...v, work_summary: e.target.value }))} rows={5} maxLength={8192} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-mono text-xs font-normal" spellCheck={false} />
            <span className="mt-1 block text-xs font-normal text-slate-500">Example: { "{\"experience\":[],\"skills\":[]}" }</span>
          </label>
        </fieldset>
        <div className="flex flex-wrap gap-3">
          <button disabled={loading || saving} type="submit" className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save profile"}</button>
          <button disabled={loading || saving} type="button" onClick={() => void load()} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800 disabled:opacity-50">Reload saved profile</button>
        </div>
        <p className="text-xs leading-5 text-slate-500">Only accounts with an authorised, verified Kingsmen identity link can read or save this profile. Identity numbers and date of birth cannot be edited through this endpoint. Profile confidence remains low until authorised evidence review.</p>
      </form>
    </main>
  );
}
