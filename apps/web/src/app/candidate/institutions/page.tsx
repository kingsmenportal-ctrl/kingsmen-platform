"use client";

import { useMemo, useState } from "react";

type Institution = { name: string; province: string; type: "University" | "University of technology"; url: string };

const institutions: Institution[] = [
  { name: "Cape Peninsula University of Technology", province: "Western Cape", type: "University of technology", url: "https://www.cput.ac.za/" },
  { name: "Central University of Technology", province: "Free State", type: "University of technology", url: "https://www.cut.ac.za/" },
  { name: "Durban University of Technology", province: "KwaZulu-Natal", type: "University of technology", url: "https://www.dut.ac.za/" },
  { name: "Mangosuthu University of Technology", province: "KwaZulu-Natal", type: "University of technology", url: "https://www.mut.ac.za/" },
  { name: "Nelson Mandela University", province: "Eastern Cape", type: "University", url: "https://www.mandela.ac.za/" },
  { name: "North-West University", province: "North West", type: "University", url: "https://www.nwu.ac.za/" },
  { name: "Rhodes University", province: "Eastern Cape", type: "University", url: "https://www.ru.ac.za/" },
  { name: "Sefako Makgatho Health Sciences University", province: "Gauteng", type: "University", url: "https://www.smu.ac.za/" },
  { name: "Sol Plaatje University", province: "Northern Cape", type: "University", url: "https://www.spu.ac.za/" },
  { name: "Stellenbosch University", province: "Western Cape", type: "University", url: "https://www.sun.ac.za/" },
  { name: "Tshwane University of Technology", province: "Gauteng", type: "University of technology", url: "https://www.tut.ac.za/" },
  { name: "University of Cape Town", province: "Western Cape", type: "University", url: "https://www.uct.ac.za/" },
  { name: "University of Fort Hare", province: "Eastern Cape", type: "University", url: "https://www.ufh.ac.za/" },
  { name: "University of Johannesburg", province: "Gauteng", type: "University", url: "https://www.uj.ac.za/" },
  { name: "University of KwaZulu-Natal", province: "KwaZulu-Natal", type: "University", url: "https://www.ukzn.ac.za/" },
  { name: "University of Limpopo", province: "Limpopo", type: "University", url: "https://www.ul.ac.za/" },
  { name: "University of Mpumalanga", province: "Mpumalanga", type: "University", url: "https://www.ump.ac.za/" },
  { name: "University of Pretoria", province: "Gauteng", type: "University", url: "https://www.up.ac.za/" },
  { name: "University of South Africa", province: "National / distance", type: "University", url: "https://www.unisa.ac.za/" },
  { name: "University of the Free State", province: "Free State", type: "University", url: "https://www.ufs.ac.za/" },
  { name: "University of the Western Cape", province: "Western Cape", type: "University", url: "https://www.uwc.ac.za/" },
  { name: "University of the Witwatersrand", province: "Gauteng", type: "University", url: "https://www.wits.ac.za/" },
  { name: "University of Venda", province: "Limpopo", type: "University", url: "https://www.univen.ac.za/" },
  { name: "University of Zululand", province: "KwaZulu-Natal", type: "University", url: "https://www.unizulu.ac.za/" },
  { name: "Vaal University of Technology", province: "Gauteng", type: "University of technology", url: "https://www.vut.ac.za/" },
  { name: "Walter Sisulu University", province: "Eastern Cape", type: "University", url: "https://www.wsu.ac.za/" },
  { name: "University of Eswatini", province: "Outside South Africa", type: "University", url: "https://www.uneswa.ac.sz/" }
];

const regulatorLinks = [
  { title: "DHET public university register", detail: "Confirm current public-university status against the Department of Higher Education and Training.", url: "https://www.dhet.gov.za/SitePages/InstUniversities.aspx" },
  { title: "DHET TVET college directory", detail: "Find public TVET colleges. Programme availability and intake must be checked with each college.", url: "https://www.dhet.gov.za/SitePages/TVETColleges.aspx" },
  { title: "DHET private higher-education register", detail: "Check registration before considering a private higher-education provider.", url: "https://www.dhet.gov.za/SitePages/DocRegisters.aspx" },
  { title: "CAO applications", detail: "For participating institutions, review CAO's current application process and programme choices.", url: "https://www.cao.ac.za/" }
];

export default function CandidateInstitutionsPage() {
  const [query, setQuery] = useState("");
  const [province, setProvince] = useState("All provinces");
  const [kind, setKind] = useState("All institution types");
  const filtered = useMemo(() => institutions.filter((item) =>
    (item.name.toLowerCase().includes(query.toLowerCase()) || item.province.toLowerCase().includes(query.toLowerCase())) &&
    (province === "All provinces" || item.province === province) &&
    (kind === "All institution types" || item.type === kind)
  ), [query, province, kind]);
  const provinces = [...new Set(institutions.map((item) => item.province))].sort();

  return (
    <main className="mx-auto w-full max-w-6xl space-y-7 px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">KINGSMEN · INSTITUTION FINDER</p>
        <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">Find an institution</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">Search a starter list of South African public universities and open official regulator registers for broader coverage. The university entries are a navigation aid, not a complete institution catalogue; Kingsmen has not verified current programme intakes, fees, eligibility or application deadlines here.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <a href="/candidate/dashboard" className="rounded-xl border border-slate-500 px-4 py-3 text-sm font-bold text-white">Candidate dashboard</a>
          <a href="/candidate/opportunity-matches" className="rounded-xl bg-amber-300 px-4 py-3 text-sm font-bold text-slate-950">Verified opportunity matches</a>
        </div>
      </header>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="block text-sm font-semibold text-slate-800">Search name or province
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="e.g. Gauteng, Cape Town, Wits" className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 px-3 font-normal" />
          </label>
          <label className="block text-sm font-semibold text-slate-800">Province
            <select value={province} onChange={(event) => setProvince(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 font-normal">
              <option>All provinces</option>
              {provinces.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold text-slate-800">Institution type
            <select value={kind} onChange={(event) => setKind(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 font-normal">
              <option>All institution types</option><option>University</option><option>University of technology</option>
            </select>
          </label>
        </div>
        <p className="text-sm text-slate-600" aria-live="polite">Showing {filtered.length} of {institutions.length} starter records.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => <article key={item.name} className="flex flex-col rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-amber-700">{item.type}</p>
            <h2 className="mt-2 font-bold text-slate-950">{item.name}</h2>
            <p className="mt-1 text-sm text-slate-600">{item.province}</p>
            <a className="mt-4 inline-flex min-h-10 items-center self-start rounded-lg bg-slate-950 px-3 py-2 text-sm font-semibold text-white" href={item.url} target="_blank" rel="noopener noreferrer">Open official website ↗</a>
          </article>)}
          {filtered.length === 0 && <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-700 sm:col-span-2 lg:col-span-3">No starter record matches those filters. Clear the search or use the official registers below.</p>}
        </div>
      </section>

      <section className="space-y-3">
        <div><h2 className="text-xl font-bold text-slate-950">Official registers and application routes</h2><p className="mt-1 text-sm text-slate-600">Use these regulator/provider sources to extend beyond the starter list.</p></div>
        <div className="grid gap-3 md:grid-cols-2">
          {regulatorLinks.map((item) => <article key={item.title} className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-bold text-slate-950">{item.title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{item.detail}</p>
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex font-semibold text-slate-900 underline underline-offset-4">Open official source ↗</a>
          </article>)}
        </div>
      </section>

      <aside className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
        <strong>Important:</strong> Opening an institution website is not an application submitted through Kingsmen. Before an opportunity is recommended as open, Kingsmen must verify the exact programme, current intake, eligibility, deadline and source freshness. Candidate profiles and applications are not saved by this directory page.
      </aside>
    </main>
  );
}
