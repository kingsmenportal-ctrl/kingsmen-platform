"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type PlanTask = { id: string; day: string; title: string; detail: string; pathway: string };
type WeeklyPlan = { id: string; owner_id: string; week_start: string; title: string; focus: string; tasks: PlanTask[]; completed_task_ids: string[]; generated_at: string; updated_at: string };

const FALLBACK_TASKS: PlanTask[] = [
  { id: "profile-readiness", day: "Monday", title: "Review your candidate profile", detail: "Check your personal details, qualifications, contact information and missing fields.", pathway: "Profile readiness" },
  { id: "opportunity-review", day: "Tuesday", title: "Review verified opportunities", detail: "Use Kingsmen's verified catalogue. A source link alone does not prove an opportunity is open.", pathway: "Opportunity discovery" },
  { id: "documents", day: "Wednesday", title: "Prepare supporting documents", detail: "Check the requirements for your chosen route and identify missing documents.", pathway: "Document readiness" },
  { id: "application", day: "Thursday", title: "Advance one application", detail: "Save or resume an application in Kingsmen. Preparation is not submission.", pathway: "Application progress" },
  { id: "status-review", day: "Friday", title: "Review application statuses", detail: "Check outstanding actions and record evidence accurately. Provider receipt requires provider-origin evidence.", pathway: "Follow-up" },
  { id: "skills", day: "Saturday", title: "Complete a short readiness activity", detail: "Spend 10–20 minutes improving a relevant skill, CV section or interview answer.", pathway: "Personal development" },
  { id: "weekly-review", day: "Sunday", title: "Review progress and plan ahead", detail: "Review completed tasks, carry forward unfinished work and prepare next week's priorities.", pathway: "Weekly review" }
];

function getAccessToken(): string | null {
  try {
    const raw = window.localStorage.getItem("sb-euhubhhnumtibbyufghm-auth-token");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed.access_token === "string" ? parsed.access_token : null;
  } catch { return null; }
}

function getUpcomingWeekStart(): string {
  const date = new Date();
  const daysUntilMonday = (8 - date.getDay()) % 7;
  date.setDate(date.getDate() + daysUntilMonday);
  date.setHours(12, 0, 0, 0);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Weekly Plan persistence is not configured for this deployment.");
  return { url: url.replace(/\/$/, ""), anonKey };
}

async function requestJson(url: string, token: string, anonKey: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set("apikey", anonKey);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Content-Type", "application/json");
  const response = await fetch(url, { ...init, cache: "no-store", headers });
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new Error(body && typeof body.message === "string" ? body.message : `Request failed (${response.status})`);
  return body;
}

export default function CandidateWeeklyPlan() {
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingTask, setSavingTask] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const weekStart = useMemo(getUpcomingWeekStart, []);

  const loadPlan = useCallback(async () => {
    setLoading(true); setError(""); setSaveMessage("");
    try {
      const token = getAccessToken();
      if (!token) throw new Error("Sign in to Kingsmen to create and save your weekly plan.");
      const { url, anonKey } = getConfig();
      const user = await requestJson(`${url}/auth/v1/user`, token, anonKey);
      if (!user || typeof user.id !== "string") throw new Error("Your authenticated Kingsmen identity could not be confirmed.");
      const query = new URLSearchParams({ select: "id,owner_id,week_start,title,focus,tasks,completed_task_ids,generated_at,updated_at", owner_id: `eq.${user.id}`, week_start: `eq.${weekStart}`, limit: "1" });
      const existing = await requestJson(`${url}/rest/v1/candidate_weekly_plans?${query}`, token, anonKey) as WeeklyPlan[];
      if (Array.isArray(existing) && existing.length > 0) { setPlan(existing[0]); return; }
      const payload = { owner_id: user.id, week_start: weekStart, title: "My Weekly Plan", focus: "Build steady progress across your Kingsmen journey using manageable, evidence-based actions.", tasks: FALLBACK_TASKS, completed_task_ids: [], generated_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      const created = await requestJson(`${url}/rest/v1/candidate_weekly_plans?on_conflict=owner_id,week_start`, token, anonKey, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify(payload) }) as WeeklyPlan[];
      if (!Array.isArray(created) || !created[0]) throw new Error("Kingsmen did not return the saved weekly plan.");
      setPlan(created[0]);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load your weekly plan."); }
    finally { setLoading(false); }
  }, [weekStart]);

  useEffect(() => { void loadPlan(); }, [loadPlan]);

  async function toggleTask(taskId: string) {
    if (!plan || savingTask) return;
    setSavingTask(taskId); setError(""); setSaveMessage("");
    const previous = plan.completed_task_ids ?? [];
    const next = previous.includes(taskId) ? previous.filter(id => id !== taskId) : [...previous, taskId];
    try {
      const token = getAccessToken();
      if (!token) throw new Error("Your session expired. Sign in again before saving progress.");
      const { url, anonKey } = getConfig();
      const query = new URLSearchParams({ owner_id: `eq.${plan.owner_id}`, week_start: `eq.${plan.week_start}` });
      await requestJson(`${url}/rest/v1/candidate_weekly_plans?${query}`, token, anonKey, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ completed_task_ids: next, updated_at: new Date().toISOString() }) });
      setPlan({ ...plan, completed_task_ids: next, updated_at: new Date().toISOString() });
      setSaveMessage("Progress saved to your Kingsmen account.");
    } catch (e) { setError(e instanceof Error ? e.message : "Progress could not be saved."); }
    finally { setSavingTask(null); }
  }

  const completed = plan?.completed_task_ids?.length ?? 0;
  const tasks = plan?.tasks ?? FALLBACK_TASKS;
  const percent = Math.round((completed / Math.max(tasks.length, 1)) * 100);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-3xl border border-slate-800 bg-slate-950 p-6 text-white sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">KINGSMEN ONE · PERSONAL DEVELOPMENT</p>
        <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">My Weekly Plan</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">A manageable set of actions to help you move forward across your Kingsmen journey. Your plan is saved to your account and progress is private to your authenticated identity.</p>
        <p className="mt-4 text-sm font-semibold text-amber-200">Week starting {new Date(`${weekStart}T12:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" })}</p>
      </header>
      {error && <section role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">{error}</section>}
      {saveMessage && <p role="status" className="text-sm font-medium text-emerald-700">{saveMessage}</p>}
      {loading ? <section aria-live="polite" className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Loading your saved weekly plan…</section> : plan ? <>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-bold text-slate-950">This week’s progress</h2><p className="mt-1 text-sm text-slate-600">{completed} of {tasks.length} actions completed</p></div><p className="text-3xl font-black text-slate-950">{percent}%</p></div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Weekly task completion"><div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${percent}%` }} /></div>
          <p className="mt-4 text-sm leading-6 text-slate-700">{plan.focus}</p>
        </section>
        <section aria-labelledby="weekly-tasks-heading" className="space-y-3"><h2 id="weekly-tasks-heading" className="text-xl font-bold text-slate-950">Your action list</h2>
          {tasks.map(task => { const isDone = (plan.completed_task_ids ?? []).includes(task.id); return <article key={task.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="flex items-start gap-3"><input id={`task-${task.id}`} type="checkbox" checked={isDone} disabled={savingTask !== null} onChange={() => void toggleTask(task.id)} className="mt-1 h-5 w-5 rounded border-slate-300 accent-slate-900 disabled:opacity-50" /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><label htmlFor={`task-${task.id}`} className={`cursor-pointer font-semibold ${isDone ? "text-slate-500 line-through" : "text-slate-950"}`}>{task.day} — {task.title}</label><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{task.pathway}</span></div><p className="mt-2 text-sm leading-6 text-slate-600">{task.detail}</p>{savingTask === task.id && <p className="mt-2 text-xs text-slate-500">Saving progress…</p>}</div></div></article>; })}
        </section>
      </> : <section className="rounded-2xl border border-slate-200 bg-white p-6"><h2 className="font-bold text-slate-950">Weekly plan unavailable</h2><p className="mt-2 text-sm leading-6 text-slate-600">The plan could not be loaded or saved. Check your sign-in and try again. Kingsmen will not claim that progress is saved until the database confirms it.</p><button type="button" onClick={() => void loadPlan()} className="mt-4 rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white">Try again</button></section>}
      <aside className="rounded-2xl border border-amber-200 bg-amber-50 p-5"><h2 className="font-bold text-slate-950">How your plan is personalised</h2><p className="mt-2 text-sm leading-6 text-slate-700">Until your goals and profile context are available to this module, Kingsmen uses a general candidate-readiness plan. A task marked complete records your action only; it does not prove an application was submitted, a provider received it, or an outcome was achieved.</p></aside>
    </main>
  );
}
