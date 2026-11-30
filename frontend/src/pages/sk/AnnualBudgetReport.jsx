// The SK Annual Budget in the SK's own four-part form (portrait, with the four official logos):
// Part I beginning cash balance, Part II receipts, Part III expenditure program (General
// Administration by object of expenditure; youth development PPAs by program group), Part IV
// ending balance. Figures come from the year's Annual Budget and PPAs and can't be typed over —
// change them there, then refresh. Only the signatories are edited here.
import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AlertTriangle } from 'lucide-react';
import api from '../../lib/api';
import { Spinner } from '../../components/ui';
import ReportToolbar from '../../components/reports/ReportToolbar';
import { persistReport, printHtml, downloadExcel, letterhead, escHtml as esc } from '../../lib/reports';

const CUR = new Date().getFullYear();
const YEARS = [CUR + 1, CUR, CUR - 1, CUR - 2];
const n = (v) => Number(v) || 0;
const money = (v) => n(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const RED = '#c0392b';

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
  certifiedBy: s.certifiedBy || '', certifiedByTitle: s.certifiedByTitle || 'SK Secretary',
  approvedBy: s.approvedBy || '', approvedByTitle: s.approvedByTitle || 'SK Chairperson',
});

// The printed document (also shown on screen as the preview)
function buildHtml(doc) {
  const B = 'border-left:1px solid #333;border-right:1px solid #333;';
  const cell = (v, { al = 'left', bold = false, pad = 0, extra = '' } = {}) =>
    `<td style="${B}padding:3px 6px 3px ${6 + pad}px;text-align:${al};vertical-align:top;${bold ? 'font-weight:bold;' : ''}${extra}">${v}</td>`;
  const amt = (v, bold = false, show = true) => cell(show ? `₱&nbsp;${money(v)}` : '', { al: 'right', bold, extra: 'white-space:nowrap;' });
  const row = (label, amount, { pad = 0, bold = false, er = '', pi = '', showAmount = true, top = false } = {}) =>
    `<tr${top ? ' style="border-top:1px solid #333;"' : ''}>${cell(label, { pad, bold })}${amt(amount, bold, showAmount)}${cell(esc(er), { extra: 'white-space:pre-line;' })}${cell(esc(pi), { extra: 'white-space:pre-line;' })}</tr>`;
  const band = (text, light = false) =>
    `<tr><td colspan="4" style="border:1px solid #333;padding:4px 6px;font-weight:bold;background:${light ? '#f4c7c3' : RED};color:${light ? '#111' : '#fff'};">${esc(text)}</td></tr>`;
  const r = doc.receipts;
  const begin = r.beginningBalance === '' || r.beginningBalance == null;

  let body = '';
  body += `<tr>${cell('<b>Part I. Beginning Cash Balance</b>')}${cell(begin ? '₱&nbsp;&nbsp;-' : `₱&nbsp;${money(r.beginningBalance)}`, { al: 'right', extra: 'white-space:nowrap;' })}${cell('')}${cell('')}</tr>`;
  body += row('<b>Part II. Receipts Program</b>', 0, { showAmount: false });
  body += row('Ten Percent (10%) of the general fund of the Barangay', r.tenPercentShare, { pad: 14 });
  if (n(r.otherReceipts)) body += row('Other receipts (miscellaneous income)', r.otherReceipts, { pad: 14 });
  body += row('TOTAL ESTIMATED FUNDS AVAILABLE FOR APPROPRIATION', r.totalAvailable, { bold: true });
  body += row('<b>Part III. Expenditure Program</b>', 0, { showAmount: false });

  body += band('GENERAL ADMINISTRATION PROGRAM: CURRENT OPERATING EXPENDITURES');
  for (const c of doc.generalAdmin.classes) {
    body += c.cls === 'co' ? band(c.label.toUpperCase()) : row(`<b>${esc(c.label)}</b>`, 0, { showAmount: false });
    for (const l of c.lines) {
      const itemsTotal = l.items.reduce((t, i) => t + n(i.amount), 0);
      const own = Math.round((n(l.amount) - itemsTotal) * 100) / 100;
      body += row(esc(l.title), own, { pad: 14, showAmount: own > 0, er: l.expectedResults, pi: l.performanceIndicator });
      for (const i of l.items) body += row(`<b>${esc(i.ppa)}</b>`, i.amount, { pad: 34, er: i.expectedResults, pi: i.performanceIndicator });
    }
    body += row(`TOTAL ${c.cls.toUpperCase()}`, c.total, { bold: true });
  }
  body += row('TOTAL GENERAL ADMINISTRATION PROGRAM', doc.generalAdmin.total, { bold: true, top: true });

  body += band('SK YOUTH DEVELOPMENT AND EMPOWERMENT PROGRAMS');
  if (!doc.youth.groups.length) body += row('<i>No youth development PPAs for this year yet.</i>', 0, { pad: 14, showAmount: false });
  for (const g of doc.youth.groups) {
    body += band(`${g.letter}. ${g.area}`, true);
    for (const c of g.classes) {
      body += row(c.label, 0, { pad: 14, showAmount: false });
      for (const p of c.rows) body += row(`<b>${esc(p.ppa)}</b>`, p.amount, { pad: 28, er: p.expectedResults, pi: p.performanceIndicator });
    }
    body += row('Total', g.total, { bold: true, top: true });
  }
  body += row('Total for Youth Development and Empowerment Programs', doc.youth.total, { bold: true, top: true });
  body += row('TOTAL EXPENDITURE PROGRAM', doc.totalExpenditure, { bold: true, top: true });
  body += row('PART IV. ENDING BALANCE', doc.endingBalance, { bold: true, top: true });

  const th = (t, w) => `<th style="border:1px solid #333;padding:6px 4px;background:${RED};color:#fff;width:${w};">${t}</th>`;
  const s = doc.signatories;
  const sig = (label, name, title) => `<td style="width:33%;vertical-align:top;border:0;">${label}<br><br><br><b>${esc(name)}</b><br>${esc(title)}</td>`;

  return `<div style="font-family:Arial,sans-serif;font-size:11px;color:#111;">
    ${letterhead(`ANNUAL BUDGET F.Y. ${doc.fiscalYear}`)}
    <table style="border-collapse:collapse;width:100%;border-bottom:1px solid #333;">
      <thead><tr>${th('OBJECT OF EXPENDITURES', '34%')}${th('BUDGET YEAR EXPENDITURES (Proposed)', '16%')}${th('EXPECTED RESULTS', '25%')}${th('PERFORMANCE INDICATORS', '25%')}</tr></thead>
      <tbody>${body}</tbody>
    </table>
    <p style="margin-top:10px;font-style:italic;">We hereby certify that the information presented above are true and correct. We further certify that the foregoing estimated receipts are reasonably projected as collectible for the budget year.</p>
    <table style="width:100%;margin-top:20px;border-collapse:collapse;">
      <tr>${sig('Prepared by:', s.preparedBy, s.preparedByTitle)}${sig('Certified by:', s.certifiedBy, s.certifiedByTitle)}${sig('Approved by:', s.approvedBy, s.approvedByTitle)}</tr>
    </table>
  </div>`;
}

export default function AnnualBudgetReport() {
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
        if (r.data.report?.type === 'annual_budget' && saved?.receipts) {
          setStatus(r.data.report.status || 'draft');
          setDoc({ ...saved, signatories: sigDefaults(saved.signatories) }); setDirty(false); return;
        }
        setSavedId(null); // not a saved Annual Budget: start a new one from the records
      }
      const { data } = await api.get('/finance/reports/annual-budget/prefill', { params: { year: y } });
      setDoc({ ...data, signatories: sigDefaults(data.signatories) });
      setDirty(false);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not load the Annual Budget.');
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
        title: `Annual Budget FY ${doc.fiscalYear}`,
        type: 'annual_budget',
        fiscalYear: doc.fiscalYear,
        periodStart: `${doc.fiscalYear}-01-01`,
        periodEnd: `${doc.fiscalYear}-12-31`,
        data: doc,
        summary: { totalAvailable: doc.receipts.totalAvailable, totalExpenditure: doc.totalExpenditure, endingBalance: doc.endingBalance },
        status: nextStatus,
      });
      setSavedId(id); setStatus(nextStatus); setDirty(false);
      toast.success(nextStatus === 'finalized' ? 'Annual Budget finalized and saved.' : 'Saved.');
    } catch (e) { toast.error(e.response?.data?.message || 'Save failed.'); }
    finally { setSaving(false); }
  };

  const printDoc = () => { if (!printHtml(`Annual Budget FY ${doc.fiscalYear}`, html, { portrait: true })) toast.error('Allow pop-ups to print.'); };
  const exportExcel = () => downloadExcel(`Annual_Budget_FY_${doc.fiscalYear}.xls`, html);

  return (
    <div className="space-y-6">
      <ReportToolbar
        title={`Annual Budget · FY ${doc.fiscalYear}`}
        description="The SK Annual Budget in its official form, from the year’s Annual Budget and PPAs. Prints portrait with the official logos."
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
          <span>No Annual Budget is set for FY {doc.fiscalYear}, so Parts I and II are empty. Enter it on the <Link to={`${base}/budget`} className="font-semibold text-primary hover:underline">Annual Budget</Link> page, then refresh.</span>
        </p>
      )}
      {doc.endingBalance < 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-fg">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
          <span>The expenditure program is more than the funds available, so the ending balance is negative.</span>
        </p>
      )}

      <p className="text-sm text-muted">
        The amounts, expected results and performance indicators come from the Annual Budget and each PPA and can’t be typed over here. Change them there, then press Refresh.
      </p>

      <div className="grid gap-4 sm:grid-cols-3">
        <SigField heading="Prepared by" name={doc.signatories.preparedBy} title={doc.signatories.preparedByTitle} onName={(v) => setSig('preparedBy', v)} onTitle={(v) => setSig('preparedByTitle', v)} />
        <SigField heading="Certified by" name={doc.signatories.certifiedBy} title={doc.signatories.certifiedByTitle} onName={(v) => setSig('certifiedBy', v)} onTitle={(v) => setSig('certifiedByTitle', v)} />
        <SigField heading="Approved by" name={doc.signatories.approvedBy} title={doc.signatories.approvedByTitle} onName={(v) => setSig('approvedBy', v)} onTitle={(v) => setSig('approvedByTitle', v)} />
      </div>

      {/* Preview: the same document that prints, on white paper */}
      <div tabIndex={0} role="region" aria-label="Annual Budget document" className="overflow-x-auto rounded-xl border border-border bg-surface2 p-3 sm:p-6">
        <div className="mx-auto min-w-[720px] max-w-[860px] bg-white p-6 shadow-card" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}
