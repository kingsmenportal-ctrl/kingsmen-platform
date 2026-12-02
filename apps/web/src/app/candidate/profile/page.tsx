"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getFreshCandidateSession } from "@/lib/candidate-auth-session";

type Pathway = "higher_education" | "tvet" | "seta_learnership" | "internship" | "apprenticeship" | "employment";
type Profile = {
  displayName?: string;
  phone?: string;
  province?: string;
  highestQualification?: string;
  studyInterests?: string;
  employmentInterests?: string;
  preferredLocation?: string;
};
type ProfileResponse = {
  ok?: boolean;
  profile?: Profile;
  pathwayPreferences?: Pathway[];
  consent?: { status?: string; version?: string | null; text?: string };
  completeness?: { percent?: number; missing?: string[] };
  candidateReference?: string | null;
  identityStatus?: string;
  persistence?: string;
  message?: string;
  error?: string;
  code?: string;
};
const SESSION_KEY = "sb-euhubhhnumtibbyufghm-auth-token";
const PATHWAYS: { value: Pathway; label: string }[] = [
  { value: "higher_education", label: "Higher Education" },
  { value: "tvet", label: "TVET" },
  { value: "seta_learnership", label: "SETA programmes and learnerships" },
  { value: "internship", label: "Internships" },
  { value: "apprenticeship", label: "Apprenticeships" },
  { value: "employment", label: "Employment" }
];
const EMPTY: Profile = { displayName: "", phone: "", province: "", highestQualification: "", studyInterests: "", employmentInterests: "", preferredLocation: "" };

function getSession(): { access_token?: string; refresh_token?: string } | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch { return null; }
}
function serviceConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Kingsmen profile service is not configured for this deployment.");
  return { url, key };
}

export default function CandidateProfilePage() {
  const [profile, setProfile] = useState<Profile>(EMPTY);
  const [pathways, setPathways] = useState<Pathway[]>([]);
  const [consentText, setConsentText] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [candidateReference, setCandidateReference] = useState<string | null>(null);
  const [identityStatus, setIdentityStatus] = useState("UNKNOWN");
  const [completeness, setCompleteness] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function request(action: "load" | "save", accepted = false): Promise<ProfileResponse> {
    const session = await getFreshCandidateSession();
    if (!session?.token) throw new Error("Sign in first to open your saved profile.");
    const { url, key, token } = session;
    const response = await fetch(`${url}/functions/v1/candidate-master-profile`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...(action === "save" ? { profile, pathwayPreferences: pathways, consentAccepted: accepted } : {}) }),
      cache: "no-store"
    });
    const body = await response.json().catch(() => ({})) as ProfileResponse;
    if (!response.ok || body.ok === false) {
      if (response.status === 401) window.localStorage.removeItem(SESSION_KEY);
      throw new Error(body.error || body.message || body.code || `Profile request failed (${response.status}).`);
    }
    return body;
  }

  async function load(showMessage = false) {
    setLoading(true); setError(""); if (showMessage) setMessage("");
    try {
      const data = await request("load");
      setProfile({ ...EMPTY, ...(data.profile ?? {}) });
      setPathways((data.pathwayPreferences ?? []).filter(value => PATHWAYS.some(p => p.value === value)));
      setConsentText(data.consent?.text ?? "");
      setConsentAccepted(data.consent?.status === "ACTIVE");
      setCandidateReference(data.candidateReference ?? null);
      setIdentityStatus(data.identityStatus ?? "UNKNOWN");
      setCompleteness(data.completeness?.percent ?? 0);
      if (showMessage) setMessage("Reloaded the saved profile from Kingsmen.");
      if (data.identityStatus === "NOT_PROVISIONED") setMessage(data.message ?? "Complete your profile to create your candidate record.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load profile.");
    } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  function togglePathway(value: Pathway, checked: boolean) {
    setPathways(current => checked ? [...new Set([...current, value])] : current.filter(v => v !== value));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    if (!consentAccepted) { setError("Please accept the profile-processing consent before saving."); setSaving(false); return; }
    if ((profile.displayName ?? "").trim().length < 2) { setError("Enter your name (at least 2 characters)."); setSaving(false); return; }
    try {
      const data = await request("save", true);
      setProfile({ ...EMPTY, ...(data.profile ?? profile) });
      setPathways(data.pathwayPreferences ?? pathways);
      setCandidateReference(data.candidateReference ?? candidateReference);
      setIdentityStatus(data.identityStatus ?? identityStatus);
      setCompleteness(data.completeness?.percent ?? completeness);
      setConsentAccepted(data.consent?.status === "ACTIVE");
      setMessage(data.message ?? "Profile saved.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save profile."); }
    finally { setSaving(false); }
  }

  async function signOut() {
    try {
      const session = await getFreshCandidateSession();
      if (session) {
        await fetch(`${session.url}/auth/v1/logout`, {
          method: "POST",
          headers: { apikey: session.key, Authorization: `Bearer ${session.token}` },
          cache: "no-store",
          redirect: "error"
        });
      }
    } catch {
      // Local credentials are always cleared even if the upstream logout endpoint is unavailable.
    } finally {
      window.localStorage.removeItem(SESSION_KEY);
      window.localStorage.removeItem("kingsmen-auth-pkce-verifier");
      window.localStorage.removeItem("kingsmen-auth-pkce-intent");
      window.location.assign("/candidate/login");
    }
  }

  function update<K extends keyof Profile>(key: K, value: Profile[K]) {
    setProfile(current => ({ ...current, [key]: value }));
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <header className="rounded-3xl border border-slate-200 bg-white p-6">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-700">Kingsmen · Candidate workspace</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">My reusable profile</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">Maintain your information once and reuse it while preparing applications inside Kingsmen. Saving a profile does not submit an application or verify qualifications.</p>
        <nav className="mt-5 flex flex-wrap gap-3 text-sm font-semibold">
          <a className="rounded-xl border border-slate-300 px-4 py-2" href="/candidate/dashboard">Dashboard</a>
          <a className="rounded-xl border border-slate-300 px-4 py-2" href="/candidate/opportunity-matches">Opportunities</a>
          <a className="rounded-xl border border-slate-300 px-4 py-2" href="/candidate/applications">Applications</a>
          <a className="rounded-xl border border-slate-300 px-4 py-2" href="/candidate/login">Sign in / register</a>
          <button className="rounded-xl border border-slate-300 px-4 py-2" type="button" onClick={() => void signOut()}>Sign out</button>
        </nav>
      </header>
      {loading ? <p className="rounded-2xl border p-5 text-sm text-slate-600">Loading your saved profile…</p> : null}
      {error ? <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">{error}</div> : null}
      {message ? <div role="status" className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900">{message}</div> : null}
      <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="font-bold text-slate-900">Profile status</h2><p className="mt-1 text-sm text-slate-600">Identity: {identityStatus.replaceAll("_", " ").toLowerCase()}</p>{candidateReference ? <p className="mt-1 text-sm text-slate-600">Candidate reference: {candidateReference}</p> : null}</div>
          <p className="text-sm font-bold text-slate-800">Completeness: {completeness}%</p>
        </div>
        {identityStatus === "PENDING_REVIEW" ? <p className="mt-3 text-sm text-amber-800">Your profile is saved, but identity verification is pending. Access to legacy candidate records and restricted services remains blocked until authorised review.</p> : null}
      </section>
      <form onSubmit={save} className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6">
        <fieldset disabled={loading || saving} className="space-y-5 disabled:opacity-60">
          <legend className="mb-3 text-lg font-bold text-slate-950">Profile details</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-800">Full name
              <input required minLength={2} maxLength={120} value={profile.displayName ?? ""} onChange={e => update("displayName", e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" autoComplete="name" />
            </label>
            <label className="block text-sm font-semibold text-slate-800">Phone (optional)
              <input maxLength={40} value={profile.phone ?? ""} onChange={e => update("phone", e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" autoComplete="tel" placeholder="+27…" />
            </label>
            <label className="block text-sm font-semibold text-slate-800">Province
              <input maxLength={40} value={profile.province ?? ""} onChange={e => update("province", e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="e.g. Gauteng" />
            </label>
            <label className="block text-sm font-semibold text-slate-800">Preferred town or location
              <input maxLength={120} value={profile.preferredLocation ?? ""} onChange={e => update("preferredLocation", e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="e.g. Krugersdorp" />
            </label>
            <label className="block text-sm font-semibold text-slate-800 sm:col-span-2">Highest qualification
              <input maxLength={100} value={profile.highestQualification ?? ""} onChange={e => update("highestQualification", e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="e.g. Grade 12, N6, diploma" />
            </label>
            <label className="block text-sm font-semibold text-slate-800 sm:col-span-2">Study interests
              <textarea maxLength={600} rows={3} value={profile.studyInterests ?? ""} onChange={e => update("studyInterests", e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="Courses, fields or programmes you are interested in" />
            </label>
            <label className="block text-sm font-semibold text-slate-800 sm:col-span-2">Employment interests and experience
              <textarea maxLength={600} rows={3} value={profile.employmentInterests ?? ""} onChange={e => update("employmentInterests", e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" placeholder="Skills, roles or work experience" />
            </label>
          </div>
          <fieldset className="rounded-2xl border border-slate-200 p-4">
            <legend className="px-2 text-sm font-bold text-slate-900">Pathways you want to explore</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {PATHWAYS.map(pathway => <label key={pathway.value} className="flex items-start gap-3 text-sm text-slate-700"><input type="checkbox" checked={pathways.includes(pathway.value)} onChange={e => togglePathway(pathway.value, e.target.checked)} className="mt-1" /><span>{pathway.label}</span></label>)}
            </div>
          </fieldset>
        </fieldset>
        <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <h2 className="font-bold text-slate-900">Profile-processing consent</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">{consentText || "I consent to Kingsmen processing the profile information I enter for candidate profile, opportunity discovery and application-preparation support. My information is restricted to authorised use under Kingsmen's privacy and security rules. Profile saving does not submit an application or verify my qualifications."}</p>
          <label className="mt-4 flex items-start gap-3 text-sm text-slate-800"><input type="checkbox" checked={consentAccepted} onChange={e => setConsentAccepted(e.target.checked)} disabled={loading || saving} className="mt-1" /><span>I have read and consent to the profile-processing notice above.</span></label>
        </section>
        <div className="flex flex-wrap gap-3">
          <button disabled={loading || saving} type="submit" className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? "Saving…" : "Save profile"}</button>
          <button disabled={loading || saving} type="button" onClick={() => void load(true)} className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800 disabled:opacity-50">Reload saved profile</button>
        </div>
        <p className="text-xs leading-5 text-slate-500">A new account may create a profile with identity status pending review. Kingsmen does not automatically link accounts by matching email addresses. Identity numbers and date of birth are not requested here. Profile confidence remains low until authorised evidence review.</p>
      </form>
    </main>
  );
}
