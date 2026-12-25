export default function PaymentCancelPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-12">
      <section className="rounded-3xl border border-slate-200 bg-white p-7 sm:p-9">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Kingsmen · Payment checkout</p>
        <h1 className="mt-3 text-3xl font-black text-slate-950">Checkout cancelled</h1>
        <p className="mt-4 text-sm leading-6 text-slate-700">
          The checkout return alone does not create or settle a payment. Your existing order history remains governed by Kingsmen's payment ledger and verified payment evidence. You can safely return to plans or ask support to investigate an order.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="/candidate/finance" className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white">Return to plans</a>
          <a href="/candidate/support" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800">Payment support</a>
        </div>
      </section>
    </main>
  );
}