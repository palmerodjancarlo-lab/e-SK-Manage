// lib/utilizationDoc.js — the Fund Utilization Report as printed (and previewed). Shared by the
// officials' report page and the KK members' Budget page, so both show the same document.
import { letterhead, escHtml as esc } from './reports';
import { statusLabel, stageOf } from './programs';

const stageLabel = (s) => statusLabel(stageOf(s));
const n = (v) => Number(v) || 0;
const r2 = (v) => Math.round(n(v) * 100) / 100;
const money = (v) => n(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (spent, total) => (total > 0 ? `${Math.round((spent / total) * 100)}%` : '—');
const RED = '#c0392b';

export { n, r2 };

// The printed document (also shown on screen as the preview)
export function buildUtilizationHtml(doc) {
  const td = (v, { al = 'left', bold = false, pad = 0, extra = '' } = {}) =>
    `<td style="border:1px solid #333;padding:3px 6px 3px ${6 + pad}px;text-align:${al};vertical-align:top;${bold ? 'font-weight:bold;' : ''}${extra}">${v}</td>`;
  const amt = (v, bold = false) => td(v == null ? '—' : `₱&nbsp;${money(v)}`, { al: 'right', bold, extra: 'white-space:nowrap;' });
  const th = (t, w, al = 'center') => `<th style="border:1px solid #333;padding:6px 4px;background:${RED};color:#fff;width:${w};text-align:${al};">${t}</th>`;
  const band = (text, light = false) => `<tr><td colspan="6" style="border:1px solid #333;padding:4px 6px;font-weight:bold;background:${light ? '#f4c7c3' : RED};color:${light ? '#111' : '#fff'};">${esc(text)}</td></tr>`;
  const f = doc.funds;
  const t = doc.totals;

  const fundRow = (label, v, bold = false) => `<tr>${td(label, { bold })}${amt(v, bold)}</tr>`;
  const part1 = `
    <table style="border-collapse:collapse;width:60%;margin-bottom:14px;">
      <thead><tr>${th('PART I. FUNDS', '70%', 'left')}${th('AMOUNT', '30%', 'right')}</tr></thead>
      <tbody>
        ${fundRow('Beginning Cash Balance', f.beginningBalance)}
        ${fundRow('Ten Percent (10%) of the general fund of the Barangay', f.tenPercentShare)}
        ${n(f.otherReceipts) ? fundRow('Other receipts', f.otherReceipts) : ''}
        ${fundRow('Total funds available (per the Annual Budget)', f.totalAvailable, true)}
        ${fundRow(`Funds actually received and recorded (${f.receivedCount} receipt${f.receivedCount === 1 ? '' : 's'})`, f.received)}
      </tbody>
    </table>`;

  let body = '';
  if (!doc.groups.length) body += `<tr>${td('<i>No PPAs for this fiscal year yet.</i>', { extra: 'text-align:center;' })}${td('')}${td('')}${td('')}${td('')}${td('')}</tr>`;
  for (const g of doc.groups) {
    body += band(g.area, true);
    for (const p of g.rows) {
      body += `<tr>${td(`<b>${esc(p.title)}</b>${p.referenceCode ? `<br><span style="color:#555;">${esc(p.referenceCode)}</span>` : ''}`, { pad: 8 })}${td(esc(stageLabel(p.stage)), { al: 'center' })}${amt(p.appropriation)}${amt(p.spent)}${amt(p.balance)}${td(pct(p.spent, p.appropriation), { al: 'right' })}</tr>`;
    }
    body += `<tr>${td('Subtotal', { bold: true, al: 'right' })}${td('')}${amt(g.appropriation, true)}${amt(g.spent, true)}${amt(r2(g.appropriation - g.spent), true)}${td(pct(g.spent, g.appropriation), { al: 'right', bold: true })}</tr>`;
  }
  body += `<tr style="background:#f2f2f2;">${td('TOTAL', { bold: true })}${td('')}${amt(t.appropriated, true)}${amt(t.spent, true)}${amt(t.balance, true)}${td(pct(t.spent, t.appropriated), { al: 'right', bold: true })}</tr>`;

  const part2 = `
    <table style="border-collapse:collapse;width:100%;">
      <thead>
        <tr><td colspan="6" style="border:1px solid #333;padding:4px 6px;font-weight:bold;background:${RED};color:#fff;">PART II. UTILIZATION BY PROGRAM, PROJECT AND ACTIVITY (PPA)</td></tr>
        <tr>${th('PPA', '34%', 'left')}${th('STAGE', '11%')}${th('APPROPRIATION', '15%', 'right')}${th('SPENT', '15%', 'right')}${th('BALANCE', '15%', 'right')}${th('% USED', '10%', 'right')}</tr>
      </thead>
      <tbody>${body}</tbody>
    </table>`;

  const sumRow = (label, v, bold = false) => `<tr>${td(label, { bold })}${amt(v, bold)}</tr>`;
  const part3 = `
    <table style="border-collapse:collapse;width:60%;margin-top:14px;">
      <thead><tr>${th('PART III. SUMMARY', '70%', 'left')}${th('AMOUNT', '30%', 'right')}</tr></thead>
      <tbody>
        ${sumRow('Total appropriated to PPAs', t.appropriated)}
        ${sumRow('Total spent (approved expenses)', t.spent)}
        ${t.pending ? sumRow('Expenses waiting for approval (not yet counted)', t.pending) : ''}
        ${sumRow('Unappropriated balance', t.unappropriated)}
        ${sumRow('Funds received less spending (cash on hand)', t.cashOnHand)}
        ${sumRow('ENDING BALANCE (funds available less spending)', t.endingBalance, true)}
      </tbody>
    </table>`;

  const s = doc.signatories;
  const sig = (label, name, title) => `<td style="width:50%;vertical-align:top;border:0;">${label}<br><br><br><b>${esc(name)}</b><br>${esc(title)}</td>`;

  return `<div style="font-family:Arial,sans-serif;font-size:11px;color:#111;">
    ${letterhead(`FUND UTILIZATION REPORT F.Y. ${doc.fiscalYear}`)}
    <p style="text-align:center;margin:-4px 0 14px;">As of ${esc(doc.asOf)}</p>
    ${part1}${part2}${part3}
    <p style="margin-top:10px;font-style:italic;">Spent counts approved expenses charged to each PPA. Voided and rejected expenses are not included. We hereby certify that the information presented above is true and correct.</p>
    <table style="width:100%;margin-top:20px;border-collapse:collapse;">
      <tr>${sig('Prepared by:', s.preparedBy, s.preparedByTitle)}${sig('Approved by:', s.approvedBy, s.approvedByTitle)}</tr>
    </table>
  </div>`;
}
