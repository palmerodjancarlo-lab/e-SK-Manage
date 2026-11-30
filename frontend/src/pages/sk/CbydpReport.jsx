import { Fragment, useState, useEffect, useCallback } from 'react';
import { useSearchParams, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Plus, Trash2 } from 'lucide-react';
import api from '../../lib/api';
import { Button, Spinner } from '../../components/ui';
import ReportToolbar from '../../components/reports/ReportToolbar';
import { persistReport, printHtml, downloadExcel, letterhead, signatoryBlock, addMissingRows } from '../../lib/reports';

const CUR = new Date().getFullYear();
const CYCLES = [CUR + 1, CUR, CUR - 1, CUR - 2];
const n = (v) => Number(v) || 0;
const money = (v) => n(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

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

export default function CbydpReport() {
  const [params] = useSearchParams();
  const loc = useLocation();
  const base = loc.pathname.startsWith('/admin') ? '/admin' : '/sk';
  const reportId = params.get('id');
  const [from, setFrom] = useState(CUR);
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState(reportId);
  const [status, setStatus] = useState('draft');
  const [dirty, setDirty] = useState(false);
  const edit = (fn) => { setDoc(fn); setDirty(true); };

  const load = useCallback(async (f) => {
    setLoading(true);
    try {
      if (reportId) {
        const r = await api.get(`/finance/reports/${reportId}`);
        const saved = r.data.report?.data;
        const st = r.data.report?.status || 'draft';
        setStatus(st);
        setDirty(false);
        if (saved) {
          const cf = saved.cycleFrom || f;
          let centers = (saved.centers && saved.centers.length) ? saved.centers : [{ center: 'Education', rows: [] }];
          let added = 0;
          // a draft takes in the programs added since it was saved (a finalized CBYDP stays as it is)
          if (st === 'draft') {
            const fresh = await api.get('/finance/reports/cbydp/prefill', { params: { from: cf, to: cf + 2 } }).then((x) => x.data.centers || []).catch(() => []);
            ({ groups: centers, added } = addMissingRows(centers, fresh, { group: 'center', skip: saved.removed }));
          }
          setDoc({
            cycleFrom: cf,
            cycleTo: saved.cycleTo || (cf + 2),
            years: saved.years || [cf, cf + 1, cf + 2],
            centers,
            signatories: saved.signatories || {},
            removed: saved.removed || [],
          });
          if (added) { setDirty(true); toast.success(`${added} ${added === 1 ? 'program was' : 'programs were'} added since this draft was saved. Save the draft to keep ${added === 1 ? 'it' : 'them'}.`); }
          return;
        }
      }
      const { data } = await api.get('/finance/reports/cbydp/prefill', { params: { from: f, to: f + 2 } });
      setDirty(false);
      setDoc({
        cycleFrom: data.cycleFrom,
        cycleTo: data.cycleTo,
        years: data.years || [f, f + 1, f + 2],
        centers: (data.centers && data.centers.length) ? data.centers : [{ center: 'Education', rows: [] }],
        signatories: data.signatories || {},
      });
    } catch (e) {
      toast.error(e.response?.data?.message || 'Failed to load CBYDP data.');
    } finally { setLoading(false); }
  }, [reportId]);

  useEffect(() => { load(from); }, [from, load]);

  if (loading || !doc) return <div className="flex justify-center py-20"><Spinner className="h-8 w-8 text-primary" /></div>;

  const blank = () => ({ concern: '', objective: '', performanceIndicator: '', fy1: '', fy2: '', fy3: '', ppa: '', budget: 0, personResponsible: '' });
  const setSig = (k, v) => edit((d) => ({ ...d, signatories: { ...d.signatories, [k]: v } }));
  const setCenter = (ci, k, v) => edit((d) => { const centers = [...d.centers]; centers[ci] = { ...centers[ci], [k]: v }; return { ...d, centers }; });
  const setCell = (ci, ri, k, v) => edit((d) => { const centers = [...d.centers]; const rows = [...centers[ci].rows]; rows[ri] = { ...rows[ri], [k]: v }; centers[ci] = { ...centers[ci], rows }; return { ...d, centers }; });
  const addRow = (ci) => edit((d) => { const centers = [...d.centers]; centers[ci] = { ...centers[ci], rows: [...centers[ci].rows, blank()] }; return { ...d, centers }; });
  // a program row removed on purpose is not added back the next time the draft opens
  const forget = (d, rows) => [...(d.removed || []), ...rows.map((r) => r.program).filter(Boolean).map(String)];
  const delRow = (ci, ri) => edit((d) => { const centers = [...d.centers]; const row = centers[ci].rows[ri]; centers[ci] = { ...centers[ci], rows: centers[ci].rows.filter((_, i) => i !== ri) }; return { ...d, centers, removed: forget(d, [row]) }; });
  const addCenter = () => edit((d) => ({ ...d, centers: [...d.centers, { center: 'New Center of Participation', rows: [blank()] }] }));
  const delCenter = (ci) => edit((d) => ({ ...d, centers: d.centers.filter((_, i) => i !== ci), removed: forget(d, d.centers[ci].rows) }));

  const grandTotal = doc.centers.reduce((s, c) => s + c.rows.reduce((t, r) => t + n(r.budget), 0), 0);
  const [y1, y2, y3] = doc.years;

  const save = async (nextStatus) => {
    setSaving(true);
    try {
      const id = await persistReport(savedId, {
        title: `CBYDP ${doc.cycleFrom}-${doc.cycleTo}`,
        type: 'cbydp',
        periodStart: `${doc.cycleFrom}-01-01`,
        periodEnd: `${doc.cycleTo}-12-31`,
        data: doc,
        summary: { grandTotal },
        status: nextStatus,
      });
      setSavedId(id); setStatus(nextStatus); setDirty(false);
      toast.success(nextStatus === 'finalized' && status !== 'finalized' ? 'CBYDP finalized and saved.' : savedId ? 'Changes saved.' : 'Draft saved.');
    } catch (e) { toast.error(e.response?.data?.message || 'Save failed.'); }
    finally { setSaving(false); }
  };

  const buildDocHTML = () => {
    const body = doc.centers.map((c) => {
      const band = `<tr><td colspan="9" style="background:#f2b6b6;font-weight:bold;padding:4px 6px;border:1px solid #333;">${esc(c.center)}</td></tr>`;
      const rows = c.rows.map((r) => {
        const td = (v, al = 'left') => `<td style="border:1px solid #333;padding:3px 5px;text-align:${al};white-space:pre-line;">${v}</td>`; // a line per indicator
        return `<tr>${td(esc(r.concern))}${td(esc(r.objective))}${td(esc(r.performanceIndicator))}${td(esc(r.fy1), 'center')}${td(esc(r.fy2), 'center')}${td(esc(r.fy3), 'center')}${td(esc(r.ppa))}${td(r.budget ? money(r.budget) : '', 'right')}${td(esc(r.personResponsible))}</tr>`;
      }).join('');
      return band + rows;
    }).join('');

    const totalsRow = `<tr><td colspan="7" style="border:1px solid #333;padding:4px 6px;text-align:right;font-weight:bold;">GRAND TOTAL</td><td style="border:1px solid #333;padding:4px;text-align:right;font-weight:bold;">₱ ${money(grandTotal)}</td><td style="border:1px solid #333;"></td></tr>`;
    const th = (t, span = 1) => `<th colspan="${span}" style="border:1px solid #333;padding:4px;background:#c0392b;color:#fff;">${t}</th>`;
    const s = doc.signatories;

    return `<div style="font-family:Arial,sans-serif;font-size:11px;color:#111;">
      ${letterhead(`COMPREHENSIVE BARANGAY YOUTH DEVELOPMENT PROGRAM (CBYDP) FOR ${doc.cycleFrom}-${doc.cycleTo}`)}
      <table style="border-collapse:collapse;width:100%;">
        <thead>
          <tr>${th('Youth Development Concern')}${th('Objective')}${th('Performance Indicator')}${th('Target', 3)}${th('PPAs')}${th('Budget')}${th('Person Responsible')}</tr>
          <tr>${th('')}${th('')}${th('')}${th('FY ' + y1)}${th('FY ' + y2)}${th('FY ' + y3)}${th('')}${th('')}${th('')}</tr>
        </thead>
        <tbody>${body}${totalsRow}</tbody>
      </table>
      ${signatoryBlock(s)}
    </div>`;
  };

  const printDoc = () => { if (!printHtml(`CBYDP ${doc.cycleFrom}-${doc.cycleTo}`, buildDocHTML())) toast.error('Allow pop-ups to print.'); };
  const exportExcel = () => downloadExcel(`CBYDP_${doc.cycleFrom}-${doc.cycleTo}.xls`, buildDocHTML());

  return (
    <div className="space-y-6">
      <ReportToolbar
        title={`CBYDP · ${doc.cycleFrom}–${doc.cycleTo}`}
        description="Comprehensive Barangay Youth Development Program: a 3-year plan pre-filled from your programs, fully editable."
        backTo={`${base}/reports`} saved={!!savedId} status={status} dirty={dirty} saving={saving}
        reportId={savedId} onReopened={() => setStatus('draft')}
        periodLabel="Plan cycle" periodValue={savedId ? doc.cycleFrom : from}
        periodOptions={[...new Set([...CYCLES, Number(doc.cycleFrom)].filter(Number.isFinite))].map((y) => ({ value: y, label: `${y}–${y + 2}` }))}
        onPeriodChange={setFrom} onRefresh={() => load(from)}
        onExcel={exportExcel} onPrint={printDoc} onSave={save}
      />

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[1150px] text-xs">
          <thead>
            <tr className="bg-primary text-primary-fg">
              {['Youth Dev. Concern', 'Objective', 'Perf. Indicator', `FY ${y1}`, `FY ${y2}`, `FY ${y3}`, 'PPAs', 'Budget', 'Person Resp.', ''].map((h, i) => (
                <th key={i} className="border border-primary-fg/20 px-2 py-2 text-left font-bold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {doc.centers.map((c, ci) => (
              <Fragment key={ci}>
                <tr className="bg-rose-100/70 dark:bg-rose-500/15">
                  <td colSpan={9} className="px-2 py-1.5">
                    <input aria-label={`Center of participation ${ci + 1}`} value={c.center} onChange={(e) => setCenter(ci, 'center', e.target.value)} className="w-full bg-transparent font-bold text-fg outline-none" />
                  </td>
                  <td className="px-1 text-center">
                    <button onClick={() => delCenter(ci)} className="text-danger hover:opacity-70" title="Remove center" aria-label="Remove center"><Trash2 className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
                {c.rows.map((r, ri) => (
                  <tr key={ri} className="align-top">
                    <td className="border border-border px-1"><textarea rows={2} value={r.concern} aria-label={`Youth development concern, row ${ri + 1}`} onChange={(e) => setCell(ci, ri, 'concern', e.target.value)} className={taCls} /></td>
                    <td className="border border-border px-1"><textarea rows={2} value={r.objective} aria-label={`Objective, row ${ri + 1}`} onChange={(e) => setCell(ci, ri, 'objective', e.target.value)} className={taCls} /></td>
                    <td className="border border-border px-1"><textarea rows={2} value={r.performanceIndicator} aria-label={`Performance indicator, row ${ri + 1}`} onChange={(e) => setCell(ci, ri, 'performanceIndicator', e.target.value)} className={taCls} /></td>
                    <td className="border border-border px-1"><input value={r.fy1} aria-label={`Target, first year, row ${ri + 1}`} onChange={(e) => setCell(ci, ri, 'fy1', e.target.value)} className={cellCls + ' text-center'} /></td>
                    <td className="border border-border px-1"><input value={r.fy2} aria-label={`Target, second year, row ${ri + 1}`} onChange={(e) => setCell(ci, ri, 'fy2', e.target.value)} className={cellCls + ' text-center'} /></td>
                    <td className="border border-border px-1"><input value={r.fy3} aria-label={`Target, third year, row ${ri + 1}`} onChange={(e) => setCell(ci, ri, 'fy3', e.target.value)} className={cellCls + ' text-center'} /></td>
                    <td className="border border-border px-1"><textarea rows={2} value={r.ppa} aria-label={`PPAs, row ${ri + 1}`} onChange={(e) => setCell(ci, ri, 'ppa', e.target.value)} className={taCls} /></td>
                    <td className="border border-border px-1"><input type="number" value={r.budget} aria-label={`Budget, row ${ri + 1}`} onChange={(e) => setCell(ci, ri, 'budget', e.target.value)} className={numCls} /></td>
                    <td className="border border-border px-1"><textarea rows={2} value={r.personResponsible} aria-label={`Person responsible, row ${ri + 1}`} onChange={(e) => setCell(ci, ri, 'personResponsible', e.target.value)} className={taCls} /></td>
                    <td className="px-1 text-center"><button onClick={() => delRow(ci, ri)} className="text-danger hover:opacity-70" title="Remove row" aria-label="Remove row"><Trash2 className="h-3.5 w-3.5" /></button></td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={10} className="px-2 py-1">
                    <button onClick={() => addRow(ci)} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"><Plus className="h-3.5 w-3.5" /> Add row</button>
                  </td>
                </tr>
              </Fragment>
            ))}
            <tr className="bg-surface2 font-bold text-fg">
              <td colSpan={7} className="border border-border px-2 py-2 text-right">GRAND TOTAL</td>
              <td className="border border-border px-2 text-right tabular-nums">₱ {money(grandTotal)}</td>
              <td colSpan={2} className="border border-border" />
            </tr>
          </tbody>
        </table>
      </div>

      <Button variant="outline" onClick={addCenter}><Plus className="h-4 w-4" /> Add Center of Participation</Button>

      <div className="grid gap-4 sm:grid-cols-3">
        <SigField heading="Prepared by" name={doc.signatories.preparedBy || ''} title={doc.signatories.preparedByTitle || 'SK Secretary'} onName={(v) => setSig('preparedBy', v)} onTitle={(v) => setSig('preparedByTitle', v)} />
        <SigField heading="Recommending Approval" name={doc.signatories.recommendingApproval || ''} title={doc.signatories.recommendingApprovalTitle || 'SK Chairperson'} onName={(v) => setSig('recommendingApproval', v)} onTitle={(v) => setSig('recommendingApprovalTitle', v)} />
        <SigField heading="Noted and Approved" name={doc.signatories.notedApproved || ''} title={doc.signatories.notedApprovedTitle || 'Punong Barangay'} onName={(v) => setSig('notedApproved', v)} onTitle={(v) => setSig('notedApprovedTitle', v)} />
      </div>
    </div>
  );
}