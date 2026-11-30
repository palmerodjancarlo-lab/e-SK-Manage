// Fund Utilization Report — what the SK actually received and spent against the year's plan.
// The Annual Budget is the plan (made before the year); this report is the result: for every PPA
// its appropriation, what was spent from it (approved expenses only), the balance and % used,
// plus the money received and the ending balance. It doubles as the accomplishment report for the
// MYDO. Figures come from Funds & Expenses and the PPAs and can't be typed over; only the
// signatories are edited here.
import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AlertTriangle } from 'lucide-react';
import api from '../../lib/api';
import { Spinner } from '../../components/ui';
import ReportToolbar from '../../components/reports/ReportToolbar';
import { persistReport, printHtml, downloadExcel } from '../../lib/reports';
import { buildUtilizationHtml as buildHtml, n, r2 } from '../../lib/utilizationDoc';


const CUR = new Date().getFullYear();
const YEARS = [CUR + 1, CUR, CUR - 1, CUR - 2];
const today = () => new Date().toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });

function SigField({ heading, name, title, onName, onTitle }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-muted">{heading}</p>
      <input value={name} onChange={(e) => onName(e.target.value)} placeholder="Full name" aria-label={`${heading} name`}
        className="mt-2 w-full border-b border-border bg-transparent pb-1 text-center text-sm font-bold text-fg outline-none focus:border-primary" />
      <input value={title} onChange={(e) => onTitle(e.target.value)} aria-label={`${heading} position`}
        className="mt-1 w-full bg-transparent text-center text-xs text-muted outline-none" />
    </div>
  );
}

const sigDefaults = (s = {}) => ({
  preparedBy: s.preparedBy || '', preparedByTitle: s.preparedByTitle || 'SK Treasurer',
  approvedBy: s.approvedBy || '', approvedByTitle: s.approvedByTitle || 'SK Chairperson',
});

// Build the report's numbers from the year's Annual Budget summary and the PPA overview
function compose(year, annual, programs, signatories) {
  const ab = annual.annualBudget;
  // A cancelled PPA keeps, for the year, the budget the server says still counts (`kept`: all of it
  // if it had been approved, since money isn't moved to other programs; what it didn't use becomes
  // savings). Spending not charged to any PPA is its own line. So the totals are the same as on the
  // dashboard and the Annual Budget page.
  const rows = programs.filter((p) => p.status !== 'cancelled' || n(p.kept) > 0).map((p) => {
    const cancelled = p.status === 'cancelled';
    const appropriation = cancelled ? r2(p.kept) : r2(p.totalBudget);
    return {
      title: p.title, area: p.area || 'Other programs', referenceCode: p.referenceCode || '', stage: p.status,
      appropriation, spent: r2(p.spent), pending: cancelled ? 0 : r2(p.pending), balance: r2(appropriation - n(p.spent)),
    };
  });
  if (n(annual.notCharged) > 0) {
    rows.push({ title: 'Expenses not charged to a PPA', area: 'Not charged to a PPA', referenceCode: '', stage: '', appropriation: 0, spent: r2(annual.notCharged), pending: 0, balance: r2(-n(annual.notCharged)) });
  }
  const groups = [];
  for (const row of rows) {
    let g = groups.find((x) => x.area === row.area);
    if (!g) { g = { area: row.area, rows: [], appropriation: 0, spent: 0 }; groups.push(g); }
    g.rows.push(row); g.appropriation = r2(g.appropriation + row.appropriation); g.spent = r2(g.spent + row.spent);
  }
  const totalAppropriated = r2(rows.reduce((s, x) => s + x.appropriation, 0));
  const totalSpent = r2(rows.reduce((s, x) => s + x.spent, 0));
  const totalPending = r2(rows.reduce((s, x) => s + x.pending, 0));
  return {
    fiscalYear: year,
    asOf: today(),
    annualBudgetSet: !!ab,
    funds: {
      beginningBalance: ab ? r2(ab.beginningBalance) : null,
      tenPercentShare: ab ? r2(ab.tenPercentShare) : null,
      otherReceipts: ab ? r2(ab.otherReceipts) : 0,
      totalAvailable: annual.available == null ? null : r2(annual.available),
      received: r2(annual.received), receivedCount: annual.receivedCount || 0,
    },
    groups,
    totals: {
      appropriated: totalAppropriated, spent: totalSpent, pending: totalPending,
      balance: r2(totalAppropriated - totalSpent),
      unappropriated: annual.available == null ? null : r2(annual.available - totalAppropriated),
      endingBalance: annual.available == null ? null : r2(annual.available - totalSpent),
      cashOnHand: r2(n(annual.received) - totalSpent),
    },
    signatories: sigDefaults(signatories),
  };
}

export default function UtilizationReport() {
  const [params] = useSearchParams();
  const loc = useLocation();
  const base = loc.pathname.startsWith('/admin') ? '/admin' : '/sk';
  const reportId = params.get('id');
  const [year, setYear] = useState(Number(params.get('year')) || CUR);
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState(reportId);
  const [status, setStatus] = useState('draft');
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async (y) => {
    setLoading(true);
    try {
      if (reportId) {
        const r = await api.get(`/finance/reports/${reportId}`);
        const saved = r.data.report?.data;
        if (r.data.report?.type === 'utilization' && saved?.totals) {
          setStatus(r.data.report.status || 'draft');
          setDoc({ ...saved, signatories: sigDefaults(saved.signatories) }); setDirty(false); return;
        }
        setSavedId(null); // not a saved utilization report: start a new one from the records
      }
      const [annual, overview, prefill] = await Promise.all([
        api.get('/budget/annual', { params: { year: y } }),
        api.get('/budget/overview', { params: { year: y } }),
        api.get('/finance/reports/annual-budget/prefill', { params: { year: y } }).catch(() => ({ data: {} })),
      ]);
      setDoc(compose(y, annual.data, overview.data.programs || [], prefill.data?.signatories));
      setDirty(false);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not load the utilization report.');
    } finally { setLoading(false); }
  }, [reportId]);

  useEffect(() => { load(year); }, [year, load]);

  if (loading || !doc) return <div className="flex justify-center py-20" role="status"><Spinner className="h-8 w-8 text-primary" /><span className="sr-only">Loading…</span></div>;

  const setSig = (k, v) => { setDoc((d) => ({ ...d, signatories: { ...d.signatories, [k]: v } })); setDirty(true); };
  const html = buildHtml(doc);

  const save = async (nextStatus) => {
    setSaving(true);
    try {
      const id = await persistReport(savedId, {
        title: `Fund Utilization Report FY ${doc.fiscalYear} (as of ${doc.asOf})`,
        type: 'utilization',
        fiscalYear: doc.fiscalYear,
        periodStart: `${doc.fiscalYear}-01-01`,
        periodEnd: `${doc.fiscalYear}-12-31`,
        data: doc,
        summary: { appropriated: doc.totals.appropriated, spent: doc.totals.spent, endingBalance: doc.totals.endingBalance },
        status: nextStatus,
      });
      setSavedId(id); setStatus(nextStatus); setDirty(false);
      toast.success(nextStatus === 'finalized' ? 'Utilization report finalized and saved.' : 'Saved.');
    } catch (e) { toast.error(e.response?.data?.message || 'Save failed.'); }
    finally { setSaving(false); }
  };

  const printDoc = () => { if (!printHtml(`Fund Utilization Report FY ${doc.fiscalYear}`, html, { portrait: true })) toast.error('Allow pop-ups to print.'); };
  const exportExcel = () => downloadExcel(`Fund_Utilization_FY_${doc.fiscalYear}.xls`, html);

  return (
    <div className="space-y-6">
      <ReportToolbar
        title={`Fund Utilization · FY ${doc.fiscalYear}`}
        description="What the SK actually received and spent against the Annual Budget: each PPA’s appropriation, spending, balance and % used. Use it as the accomplishment report for the MYDO."
        backTo={`${base}/reports`} saved={!!savedId} status={status} dirty={dirty} saving={saving}
        reportId={savedId} onReopened={() => setStatus('draft')}
        periodLabel="Fiscal year" periodValue={savedId ? doc.fiscalYear : year}
        periodOptions={[...new Set([...YEARS, doc.fiscalYear])].map((y) => ({ value: y, label: `FY ${y}` }))}
        onPeriodChange={setYear} onRefresh={() => load(year)}
        onExcel={exportExcel} onPrint={printDoc} onSave={save}
      />

      {!doc.annualBudgetSet && (
        <p className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-fg">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <span>No Annual Budget is set for FY {doc.fiscalYear}, so the funds available and the ending balance are blank. Enter it on the <Link to={`${base}/budget`} className="font-semibold text-primary hover:underline">Annual Budget</Link> page, then refresh.</span>
        </p>
      )}
      {doc.totals.pending > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-info/30 bg-info/10 px-4 py-3 text-sm text-fg">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-info" />
          <span>Some expenses are still waiting for approval. They are listed in Part III but not counted as spent until the Chairperson approves them.</span>
        </p>
      )}

      <p className="text-sm text-muted">
        The figures come from Funds &amp; Expenses and each PPA (as of {doc.asOf}) and can’t be typed over here. Press Refresh after recording or approving expenses. Saving keeps a copy of the figures as they are today.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <SigField heading="Prepared by" name={doc.signatories.preparedBy} title={doc.signatories.preparedByTitle} onName={(v) => setSig('preparedBy', v)} onTitle={(v) => setSig('preparedByTitle', v)} />
        <SigField heading="Approved by" name={doc.signatories.approvedBy} title={doc.signatories.approvedByTitle} onName={(v) => setSig('approvedBy', v)} onTitle={(v) => setSig('approvedByTitle', v)} />
      </div>

      {/* Preview: the same document that prints, on white paper */}
      <div tabIndex={0} role="region" aria-label="Fund Utilization Report document" className="overflow-x-auto rounded-xl border border-border bg-surface2 p-3 sm:p-6">
        <div className="mx-auto min-w-[720px] max-w-[860px] bg-white p-6 shadow-card" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}
