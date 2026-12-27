"use client";

import { useEffect, useState } from "react";
import { signOutSupabase } from "@/lib/supabase-auth";

export default function LogoutPage() {
  const [message, setMessage] = useState("Ending your Kingsmen session…");
  useEffect(() => {
    let active = true;
    void signOutSupabase().then(() => {
      if (!active) return;
      setMessage("You have been signed out.");
      window.location.replace("/login");
    }).catch(cause => {
      if (!active) return;
      setMessage((cause instanceof Error ? cause.message + " " : "") + "Your local session has been cleared. Return to sign in.");
    });
    return () => { active = false; };
  }, []);

  return <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
    <section className="w-full max-w-lg rounded-3xl border border-slate-800 bg-white p-8 shadow-2xl">
      <p className="text-xs font-black tracking-[0.24em] text-slate-500">KINGSMEN</p>
      <h1 className="mt-5 text-2xl font-black text-slate-950">Signing out</h1>
      <p role="status" className="mt-4 text-sm leading-6 text-slate-600">{message}</p>
      <a href="/login" className="mt-6 inline-flex rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-amber-200">Return to sign in</a>
    </section>
  </main>;
}
