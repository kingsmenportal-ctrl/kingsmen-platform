const pathways = [
  {
    code: "higher_education",
    number: "01",
    title: "Higher Education",
    description: "Universities, degrees, diplomas and institution-specific programme routes."
  },
  {
    code: "tvet",
    number: "02",
    title: "TVET",
    description: "Technical and vocational college pathways, qualifications and skills training."
  },
  {
    code: "seta_learnership",
    number: "03",
    title: "SETA programmes & learnerships",
    description: "Skills programmes, learnerships and structured workplace learning."
  },
  {
    code: "internship",
    number: "04",
    title: "Internships",
    description: "Workplace experience and early-career development opportunities."
  },
  {
    code: "apprenticeship",
    number: "05",
    title: "Apprenticeships",
    description: "Trade training, artisan pathways and supervised practical experience."
  },
  {
    code: "employment",
    number: "06",
    title: "Employment",
    description: "Jobs and employer routes, with eligibility and application requirements."
  }
] as const;

const workspaceActions = [
  {
    href: "/candidate/opportunity-matches",
    number: "A",
    title: "Explore opportunity matches",
    description: "Review candidate-relevant routes. A listing is not considered open until its current evidence is verified.",
    action: "Explore matches"
  },
  {
    href: "/candidate/saved-opportunities",
    number: "B",
    title: "Saved opportunities",
    description: "Return to routes you have saved while preparing your next steps.",
    action: "View saved routes"
  },
  {
    href: "/candidate/documents",
    number: "C",
    title: "Document Vault",
    description: "Open the document area for application-supporting files. Access must remain private and authorised.",
    action: "Open documents"
  },
  {
    href: "/personal-job-desk/application-tracker",
    number: "D",
    title: "Application tracker",
    description: "Review recorded application progress. Candidate-reported activity is not proof of provider receipt.",
    action: "Track progress"
  }
] as const;

export default function CandidateWorkbenchPage() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-950">
      <div className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
        <header className="overflow-hidden rounded-3xl bg-slate-950 text-white shadow-xl">
          <div className="grid gap-8 p-6 sm:p-9 lg:grid-cols-[1.4fr_0.6fr] lg:items-end lg:p-12">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-amber-300">KINGSMEN ONE · CANDIDATE WORKSPACE</p>
              <h1 className="mt-4 max-w-3xl text-3xl font-black tracking-tight sm:text-4xl lg:text-5xl">Your next move, managed in one place.</h1>
              <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">
                Explore six opportunity pathways, prepare your documents and keep your application journey organised inside Kingsmen. Your plan changes managed-service capacity—not which pathways you can discover.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a href="/candidate/opportunity-matches" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-amber-300 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-300 focus:ring-offset-2 focus:ring-offset-slate-950">
                  Explore opportunities <span aria-hidden="true" className="ml-2">→</span>
                </a>
                <a href="/personal-job-desk/application-tracker" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-white">
                  View application tracker
                </a>
              </div>
            </div>
            <aside className="rounded-2xl border border-white/15 bg-white/5 p-5 sm:p-6" aria-label="Application preparation principles">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">Your journey principles</p>
              <ul className="mt-4 space-y-3 text-sm leading-5 text-slate-200">
                <li className="flex gap-3"><span className="text-amber-300" aria-hidden="true">01</span><span>One reusable candidate profile.</span></li>
                <li className="flex gap-3"><span className="text-amber-300" aria-hidden="true">02</span><span>One Kingsmen workbench across six pathways.</span></li>
                <li className="flex gap-3"><span className="text-amber-300" aria-hidden="true">03</span><span>Evidence-backed status, never invented outcomes.</span></li>
              </ul>
            </aside>
          </div>
        </header>

        <section className="mt-9" aria-labelledby="pathways-heading">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Universal access</p>
              <h2 id="pathways-heading" className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Choose a pathway</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">All six pathways belong to the same Kingsmen journey. A pathway card is a category, not a claim that a specific vacancy or programme is currently open.</p>
            </div>
            <span className="inline-flex w-fit items-center rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">6 pathways</span>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {pathways.map((pathway) => (
              <article key={pathway.code} data-gate={pathway.code} className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-slate-400 hover:shadow-md sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-sm font-black text-slate-700">{pathway.number}</span>
                  <span className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Discover</span>
                </div>
                <h3 className="mt-5 text-lg font-bold tracking-tight text-slate-950">{pathway.title}</h3>
                <p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{pathway.description}</p>
                <a href="/candidate/opportunity-matches" className="mt-5 inline-flex min-h-10 items-center text-sm font-bold text-slate-900 underline decoration-amber-500 decoration-2 underline-offset-4 focus:outline-none focus:ring-2 focus:ring-slate-500">
                  Browse matching routes <span aria-hidden="true" className="ml-2 transition group-hover:translate-x-1">→</span>
                </a>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-10" aria-labelledby="workspace-heading">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Workspace tools</p>
            <h2 id="workspace-heading" className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">Keep your journey moving</h2>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {workspaceActions.map((item) => (
              <article key={item.href} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-sm font-black text-amber-900">{item.number}</span>
                <h3 className="mt-4 text-base font-bold">{item.title}</h3>
                <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{item.description}</p>
                <a href={item.href} className="mt-5 inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-800 transition hover:border-slate-500 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-500">
                  {item.action} <span aria-hidden="true" className="ml-2">→</span>
                </a>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-9 grid gap-4 lg:grid-cols-2" aria-label="Application status and CAO rules">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-base font-bold">CAO and programme choices</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">CAO is treated as one Kingsmen parent application. Programme preferences are ordered child choices under that parent—not separate Kingsmen applications for each choice.</p>
          </article>
          <article className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
            <h2 className="text-base font-bold">Status and submission safeguards</h2>
            <p className="mt-2 text-sm leading-6 text-slate-700">Prepared does not mean submitted. A candidate-reported submission is not provider-confirmed receipt, and receipt is not an admission or employment decision. Kingsmen does not guarantee admission, funding, placement or employment.</p>
          </article>
        </section>

        <footer className="mt-8 border-t border-slate-200 pt-5 text-xs leading-5 text-slate-500">
          This workbench is the navigation layer for the candidate journey. Actual profile, application and document actions must be authenticated, persisted and tested before they can be represented as completed.
        </footer>
      </div>
    </main>
  );
}
