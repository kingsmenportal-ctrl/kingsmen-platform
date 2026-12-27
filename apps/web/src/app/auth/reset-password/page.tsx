"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getSupabaseAccessToken, signOutSupabase, SupabaseAuthError, updateSupabasePassword } from "@/lib/supabase-auth";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void getSupabaseAccessToken().then(token => {
      if (!active) return;
      setReady(Boolean(token));
      if (!token) setError("Your recovery session is missing or expired. Request a fresh recovery email from the sign-in page.");
    }).catch(cause => {
      if (active) setError(cause instanceof Error ? cause.message : "The recovery session could not be checked.");
    }).finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (password !== confirm) { setError("The passwords do not match."); return; }
    setBusy(true);
    try {
      await updateSupabasePassword(password);
      setNotice("Your password was updated successfully. Signing out this recovery session…");
      await signOutSupabase().catch(() => undefined);
      window.location.replace("/login?passwordUpdated=1");
    } catch (cause) {
      setError(cause instanceof SupabaseAuthError || cause instanceof Error ? cause.message : "Password update failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <section className="w-full max-w-xl rounded-3xl border border-slate-800 bg-white p-7 shadow-2xl sm:p-10">
        <a href="/" className="text-xs font-black tracking-[0.24em] text-slate-500">KINGSMEN</a>
        <h1 className="mt-5 text-2xl font-black text-slate-950">Choose a new password</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Use the verified recovery session to update your Supabase Auth password.</p>
        {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
        {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}
        {checking ? <p className="mt-6 text-sm text-slate-600">Checking your recovery session…</p> : ready && <form onSubmit={submit} className="mt-6 space-y-5">
          <label className="grid gap-2 text-sm font-bold">New password
            <input type="password" autoComplete="new-password" minLength={10} required value={password} onChange={e => setPassword(e.target.value)} className="rounded-xl border border-slate-300 px-4 py-3 font-normal" />
          </label>
          <label className="grid gap-2 text-sm font-bold">Confirm new password
            <input type="password" autoComplete="new-password" minLength={10} required value={confirm} onChange={e => setConfirm(e.target.value)} className="rounded-xl border border-slate-300 px-4 py-3 font-normal" />
          </label>
          <button type="submit" disabled={busy} className="w-full rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-bold text-amber-200 disabled:opacity-60">{busy ? "Updating password…" : "Update password"}</button>
        </form>}
        <p className="mt-6 text-sm text-slate-600"><a href="/login" className="font-bold underline">Return to sign in</a></p>
      </section>
    </main>
  );
}
