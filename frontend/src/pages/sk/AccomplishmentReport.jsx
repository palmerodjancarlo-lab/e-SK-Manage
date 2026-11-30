// The SK Secretary's Accomplishment Report: what the SK actually did in the year or a quarter, filled in
// from the records (activities approved by the Chairperson, who attended, what was spent), fully editable,
// printed on the SK's letterhead. The Secretary prepares it (team, 2026-11-30).
// cspell:words Barangay
import { Fragment, useState, useEffect, useCallback } from 'react';
import { useSearchParams, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Plus, Trash2 } from 'lucide-react';
import api from '../../lib/api';
import { Button, Spinner } from '../../components/ui';
import ReportToolbar from '../../components/reports/ReportToolbar';
import { persistReport, printHtml, downloadExcel, letterhead, signatoryBlock, addMissingRows } from '../../lib/reports';

const CUR = new Date().getFullYear();
const n = (v) => Number(v) || 0;
const money = (v) => n(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// a period is the year and the quarter in one number: 20260 = the whole of 2026, 20263 = the 3rd quarter
const QUARTER = ['Whole year', '1st quarter (Jan to Mar)', '2nd quarter (Apr to Jun)', '3rd quarter (Jul to Sep)', '4th quarter (Oct to Dec)'];
const periodName = (y, q) => (q ? `${QUARTER[q].split(' (')[0]} of ${y}` : `FY ${y}`);
const PERIODS = [CUR, CUR - 1].flatMap((y) => [0, 1, 2, 3, 4].map((q) => ({ value: y * 10 + q, label: q ? `Q${q} ${y}` : `FY ${y}` })));
const rowKey = (r) => r.activity || r.project || r.program;

const cellCls = 'w-full resize-none bg-transparent px-1 py-1 text-xs text-fg outline-none focus:bg-primary/5 rounded';
const numCls = cellCls + ' text-right tabular-nums';
// a text cell grows with what is typed, so a long entry shows in full (no scroll arrows inside the cell)
const taCls = cellCls + ' min-h-[2.75rem] overflow-hidden [field-sizing:content]';

function SigField({ heading, name, title, onName, onTitle }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-muted">{heading}</p>
      <input aria-label={`${heading}: name`} value={name} onChange={(e) => onName(e.target.value)} placeholder="Full name"
        className="mt-2 w-full border-b border-border bg-transparent pb-1 text-center text-sm font-bold text-fg outline-none focus:border-primary" />
      <input aria-label={`${heading}: position`} value={title} onChange={(e) => onTitle(e.target.value)}
        className="mt-1 w-full bg-transparent text-center text-xs text-muted outline-none" />
    </div>
  );
}

export default function AccomplishmentReport() {
  const [params] = useSearchParams();
  const loc = useLocation();
  const base = loc.pathname.startsWith('/admin') ? '/admin' : '/sk';
  const reportId = params.get('id');
  const [period, setPeriod] = useState(CUR * 10);
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState(reportId);
  const [status, setStatus] = useState('draft');
  const [dirty, setDirty] = useState(false);
  const edit = (fn) => { setDoc(fn); setDirty(true); };

  const load = useCallback(async (p) => {
    setLoading(true);
    try {
      const fresh = async (year, quarter) => (await api.get('/finance/reports/accomplishment/prefill', { params: { year, quarter } })).data;
      if (reportId) {
        const r = await api.get(`/finance/reports/${reportId}`);
        const saved = r.data.report?.data;
        const st = r.data.report?.status || 'draft';
        setStatus(st);
        setDirty(false);
        if (saved) {
          let groups = saved.groups || [];
          let added = 0;
          // a draft takes in the activities recorded since it was saved; every edit stays
          if (st === 'draft') {
            const f = await fresh(saved.fiscalYear, saved.quarter || 0).catch(() => ({ groups: [] }));
            ({ groups, added } = addMissingRows(groups, f.groups, { group: 'title', key: rowKey, skip: saved.removed }));
          }
          setDoc({ ...saved, groups, signatories: saved.signatories || {}, removed: saved.removed || [] });
          if (added) { setDirty(true); toast.success(`${added} new ${added === 1 ? 'activity was' : 'activities were'} added from the records. Save the draft to keep ${added === 1 ? 'it' : 'them'}.`); }
          return;
        }
      }
      const year = Math.floor(p / 10), quarter = p % 10;
      const data = await fresh(year, quarter);
      setDirty(false);
      setDoc({ fiscalYear: data.fiscalYear, quarter: data.quarter, groups: data.groups || [], signatories: data.signatories || {}, removed: [] });
    } catch (e) {
      toast.error(e.response?.data?.message || 'Failed to load the Accomplishment Report.');
    } finally { setLoading(false); }
  }, [reportId]);

  useEffect(() => { load(period); }, [period, load]);

  if (loading || !doc) return <div className="flex justify-center py-20" role="status"><Spinner className="h-8 w-8 text-primary" /><span className="sr-only">Loading…</span></div>;

  const blank = () => ({ ppa: '', details: '', date: '', venue: '', participants: '', budget: 0, used: 0, status: '', remarks: '' });
  const setSig = (k, v) => edit((d) => ({ ...d, signatories: { ...d.signatories, [k]: v } }));
  const setGroup = (gi, k, v) => edit((d) => { const groups = [...d.groups]; groups[gi] = { ...groups[gi], [k]: v }; return { ...d, groups }; });
  const setCell = (gi, ri, k, v) => edit((d) => { const groups = [...d.groups]; const rows = [...groups[gi].rows]; rows[ri] = { ...rows[ri], [k]: v }; groups[gi] = { ...groups[gi], rows }; return { ...d, groups }; });
  const addRow = (gi) => edit((d) => { const groups = [...d.groups]; groups[gi] = { ...groups[gi], rows: [...groups[gi].rows, blank()] }; return { ...d, groups }; });
  // a row from the records that is removed stays out (it is not added back the next time the draft opens)
  const forget = (d, rows) => [...(d.removed || []), ...rows.map(rowKey).filter(Boolean).map(String)];
  const delRow = (gi, ri) => edit((d) => { const groups = [...d.groups]; const row = groups[gi].rows[ri]; groups[gi] = { ...groups[gi], rows: groups[gi].rows.filter((_, i) => i !== ri) }; return { ...d, groups, removed: forget(d, [row]) }; });
  const addGroup = () => edit((d) => ({ ...d, groups: [...d.groups, { title: 'Other activities', rows: [blank()] }] }));
  const delGroup = (gi) => edit((d) => ({ ...d, groups: d.groups.filter((_, i) => i !== gi), removed: forget(d, d.groups[gi].rows) }));

  const rows = doc.groups.flatMap((g) => g.rows);
  const totals = { budget: rows.reduce((s, r) => s + n(r.budget), 0), used: rows.reduce((s, r) => s + n(r.used), 0), people: rows.reduce((s, r) => s + n(r.participants), 0) };
  const done = rows.filter((r) => /completed|liquidated/i.test(r.status || '')).length;
  const name = periodName(doc.fiscalYear, doc.quarter);

  const save = async (nextStatus) => {
    setSaving(true);
    try {
      const q = doc.quarter || 0;
      const m0 = q ? (q - 1) * 3 + 1 : 1;
      const lastDay = q ? new Date(doc.fiscalYear, m0 + 2, 0).getDate() : 31;
      const id = await persistReport(savedId, {
        title: `Accomplishment Report ${q ? `Q${q} ${doc.fiscalYear}` : `FY ${doc.fiscalYear}`}`,
        type: 'accomplishment_report',
        fiscalYear: doc.fiscalYear,
        periodStart: `${doc.fiscalYear}-${String(m0).padStart(2, '0')}-01`,
        periodEnd: `${doc.fiscalYear}-${String(q ? m0 + 2 : 12).padStart(2, '0')}-${lastDay}`,
        data: doc,
        summary: { ...totals, activities: rows.length, completed: done },
        status: nextStatus,
      });
      setSavedId(id); setStatus(nextStatus); setDirty(false);
      toast.success(nextStatus === 'finalized' && status !== 'finalized' ? 'Accomplishment Report finalized and saved.' : savedId ? 'Changes saved.' : 'Draft saved.');
    } catch (e) { toast.error(e.response?.data?.message || 'Save failed.'); }
    finally { setSaving(false); }
  };

  const buildDocHTML = () => {
    const td = (v, al = 'left') => `<td style="border:1px solid #333;padding:3px 5px;text-align:${al};white-space:pre-line;vertical-align:top;">${v}</td>`;
    const body = doc.groups.map((g) => {
      const band = `<tr><td colspan="9" style="background:#f2b6b6;font-weight:bold;padding:4px 6px;border:1px solid #333;">${esc(g.title)}</td></tr>`;
      return band + g.rows.map((r) => `<tr>${td(esc(r.ppa))}${td(esc(r.details))}${td(esc(r.date))}${td(esc(r.venue))}${td(r.participants === '' || r.participants == null ? '' : esc(r.participants), 'center')}${td(n(r.budget) ? money(r.budget) : '', 'right')}${td(n(r.used) ? money(r.used) : '', 'right')}${td(esc(r.status))}${td(esc(r.remarks))}</tr>`).join('');
    }).join('');
    const tot = (v) => `<td style="border:1px solid #333;padding:4px;text-align:right;font-weight:bold;">${v}</td>`;
    const totalsRow = `<tr><td colspan="4" style="border:1px solid #333;padding:4px 6px;text-align:right;font-weight:bold;">TOTAL</td>${tot(totals.people || '')}${tot('₱ ' + money(totals.budget))}${tot('₱ ' + money(totals.used))}<td colspan="2" style="border:1px solid #333;"></td></tr>`;
    const th = (t) => `<th style="border:1px solid #333;padding:4px;background:#c0392b;color:#fff;">${t}</th>`;
    return `<div style="font-family:Arial,sans-serif;font-size:11px;color:#111;">
      ${letterhead(`SANGGUNIANG KABATAAN ACCOMPLISHMENT REPORT ${doc.quarter ? `(${QUARTER[doc.quarter].toUpperCase()}) ` : ''}F.Y. ${doc.fiscalYear}`)}
      <table style="border-collapse:collapse;width:100%;">
        <thead><tr>${th('Programs / Projects / Activities')}${th('Project')}${th('Date Conducted')}${th('Venue')}${th('No. of Participants')}${th('Budget')}${th('Amount Used')}${th('Status')}${th('Remarks')}</tr></thead>
        <tbody>${body}${totalsRow}</tbody>
      </table>
      ${signatoryBlock(doc.signatories)}
    </div>`;
  };
  const printDoc = () => { if (!printHtml(`Accomplishment Report ${name}`, buildDocHTML())) toast.error('Allow pop-ups to print.'); };
  const exportExcel = () => downloadExcel(`Accomplishment_Report_${doc.quarter ? `Q${doc.quarter}_` : 'FY_'}${doc.fiscalYear}.xls`, buildDocHTML());
  const head = ['Program / project / activity', 'Project', 'Date conducted', 'Venue', 'Participants', 'Budget', 'Amount used', 'Status', 'Remarks', ''];

  return (
    <div className="space-y-6">
      <ReportToolbar
        title={`Accomplishment Report · ${name}`}
        description="What the SK carried out, from the activities the SK Chairperson approved: when and where, who attended and what was spent. Edit anything before printing."
        backTo={`${base}/reports`} saved={!!savedId} status={status} dirty={dirty} saving={saving}
        reportId={savedId} onReopened={() => setStatus('draft')}
        periodLabel="Period" periodValue={savedId ? doc.fiscalYear * 10 + (doc.quarter || 0) : period}
        periodOptions={[...PERIODS, ...(PERIODS.some((o) => o.value === doc.fiscalYear * 10 + (doc.quarter || 0)) ? [] : [{ value: doc.fiscalYear * 10 + (doc.quarter || 0), label: name }])]}
        onPeriodChange={setPeriod} onRefresh={() => load(period)}
        onExcel={exportExcel} onPrint={printDoc} onSave={save}
      />

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[['Activities', rows.length], ['Completed', done], ['Participants', totals.people.toLocaleString('en-PH')], ['Amount used', `₱${money(totals.used)}`]].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-border bg-surface p-3">
            <dt className="text-xs font-medium text-muted">{k}</dt>
            <dd className="mt-1 text-lg font-bold tabular-nums text-fg">{v}</dd>
          </div>
        ))}
      </dl>

      {doc.groups.length === 0 && (
        <p className="rounded-xl border border-dashed border-border bg-surface px-4 py-6 text-center text-sm text-muted">
          No approved activities in this period yet. Add rows yourself, or pick another period.
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[1150px] text-xs">
          <thead>
            <tr className="bg-primary text-primary-fg">
              {head.map((h, i) => <th key={i} className="border border-primary-fg/20 px-2 py-2 text-left font-bold">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {doc.groups.map((g, gi) => (
              <Fragment key={gi}>
                <tr className="bg-rose-100/70 dark:bg-rose-500/15">
                  <td colSpan={9} className="px-2 py-1.5">
                    <input aria-label={`Program ${gi + 1}`} value={g.title} onChange={(e) => setGroup(gi, 'title', e.target.value)} className="w-full bg-transparent font-bold text-fg outline-none" />
                  </td>
                  <td className="px-1 text-center">
                    <button type="button" onClick={() => delGroup(gi)} className="text-danger hover:opacity-70" title="Remove program" aria-label={`Remove ${g.title}`}><Trash2 className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
                {g.rows.map((r, ri) => (
                  <tr key={ri} className="align-top">
                    <td className="border border-border px-1"><textarea rows={2} value={r.ppa} aria-label={`Activity, row ${ri + 1}`} onChange={(e) => setCell(gi, ri, 'ppa', e.target.value)} className={taCls} /></td>
                    <td className="border border-border px-1"><textarea rows={2} value={r.details} aria-label={`Project, row ${ri + 1}`} onChange={(e) => setCell(gi, ri, 'details', e.target.value)} className={taCls} /></td>
                    <td className="border border-border px-1"><textarea rows={2} value={r.date} aria-label={`Date conducted, row ${ri + 1}`} onChange={(e) => setCell(gi, ri, 'date', e.target.value)} className={taCls} /></td>
                    <td className="border border-border px-1"><textarea rows={2} value={r.venue} aria-label={`Venue, row ${ri + 1}`} onChange={(e) => setCell(gi, ri, 'venue', e.target.value)} className={taCls} /></td>
                    <td className="border border-border px-1"><input type="number" min={0} value={r.participants} aria-label={`Participants, row ${ri + 1}`} onChange={(e) => setCell(gi, ri, 'participants', e.target.value)} className={numCls} /></td>
                    <td className="border border-border px-1"><input type="number" min={0} value={r.budget} aria-label={`Budget, row ${ri + 1}`} onChange={(e) => setCell(gi, ri, 'budget', e.target.value)} className={numCls} /></td>
                    <td className="border border-border px-1"><input type="number" min={0} value={r.used} aria-label={`Amount used, row ${ri + 1}`} onChange={(e) => setCell(gi, ri, 'used', e.target.value)} className={numCls} /></td>
                    <td className="border border-border px-1"><input value={r.status} aria-label={`Status, row ${ri + 1}`} onChange={(e) => setCell(gi, ri, 'status', e.target.value)} className={cellCls} /></td>
                    <td className="border border-border px-1"><textarea rows={2} value={r.remarks} aria-label={`Remarks, row ${ri + 1}`} onChange={(e) => setCell(gi, ri, 'remarks', e.target.value)} className={taCls} placeholder="Results, issues…" /></td>
                    <td className="px-1 text-center"><button type="button" onClick={() => delRow(gi, ri)} className="text-danger hover:opacity-70" title="Remove row" aria-label={`Remove row ${ri + 1}`}><Trash2 className="h-3.5 w-3.5" /></button></td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={10} className="px-2 py-1">
                    <button type="button" onClick={() => addRow(gi)} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"><Plus className="h-3.5 w-3.5" /> Add row</button>
                  </td>
                </tr>
              </Fragment>
            ))}
            <tr className="bg-surface2 font-bold text-fg">
              <td colSpan={4} className="border border-border px-2 py-2 text-right">TOTAL</td>
              <td className="border border-border px-2 text-right tabular-nums">{totals.people || ''}</td>
              <td className="border border-border px-2 text-right tabular-nums">₱ {money(totals.budget)}</td>
              <td className="border border-border px-2 text-right tabular-nums">₱ {money(totals.used)}</td>
              <td colSpan={3} className="border border-border" />
            </tr>
          </tbody>
        </table>
      </div>

      <Button variant="outline" onClick={addGroup}><Plus className="h-4 w-4" /> Add a group of activities</Button>

      <div className="grid gap-4 sm:grid-cols-3">
        <SigField heading="Prepared by" name={doc.signatories.preparedBy || ''} title={doc.signatories.preparedByTitle || 'SK Secretary'} onName={(v) => setSig('preparedBy', v)} onTitle={(v) => setSig('preparedByTitle', v)} />
        <SigField heading="Recommending Approval" name={doc.signatories.recommendingApproval || ''} title={doc.signatories.recommendingApprovalTitle || 'SK Chairperson'} onName={(v) => setSig('recommendingApproval', v)} onTitle={(v) => setSig('recommendingApprovalTitle', v)} />
        <SigField heading="Noted and Approved" name={doc.signatories.notedApproved || ''} title={doc.signatories.notedApprovedTitle || 'Punong Barangay'} onName={(v) => setSig('notedApproved', v)} onTitle={(v) => setSig('notedApprovedTitle', v)} />
      </div>
    </div>
  );
}
