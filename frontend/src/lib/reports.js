// Shared helpers for the SK's official documents (Annual Budget, ABYIP, CBYDP).
import api from './api';

export const REPORT_STATUS_LABEL = { draft: 'Draft', finalized: 'Finalized', submitted: 'Submitted' };
export const REPORT_STATUS_TONE = { draft: 'default', finalized: 'info', submitted: 'success' };
// 'accomplishment' is the stored type of the old Financial report (replaced by the Annual Budget document)
export const REPORT_TYPE_LABEL = { abyip: 'ABYIP', cbydp: 'CBYDP', accomplishment: 'Financial report', annual_budget: 'Annual Budget', utilization: 'Fund Utilization' };
// Reports saved before the rename are titled "Accomplishment Report FY …" — show the new name
export const reportTitle = (r) => String(r?.title || '').replace(/^Accomplishment Report/i, 'Financial Report');

// Saving the same document again updates it — it never creates a second copy.
// Returns the report id (new or existing).
export async function persistReport(id, payload) {
  if (id) {
    await api.put(`/finance/reports/${id}`, payload);
    return id;
  }
  const { data } = await api.post('/finance/reports', payload);
  return data.report?._id || null;
}

export const reportNumber = (v) => Number(v) || 0;
export const reportMoney = (v) => reportNumber(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The four logos on the SK's official documents, as on the SK's signed Annual Budget:
// Municipality and Barangay on the left of the text, SK Tawiran and Bagong Pilipinas on the right.
// The image files are trimmed so each seal fills its square and prints at the same size.
const logo = (file, alt) => {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `<img src="${origin}/logos/${file}" alt="${alt}" style="display:inline-block;height:86px;width:86px;object-fit:contain;vertical-align:middle;">`;
};
const LH_CELL = 'border:0;padding:0 6px;vertical-align:middle;';
const LH_TEXT = "font-family:'Times New Roman',Times,serif;font-size:15px;line-height:1.25;text-align:center;";

// Letterhead (as on the SK's documents) + the document title
export const letterhead = (heading) => `
  <table style="border-collapse:collapse;margin:0 auto 6px;">
    <tr>
      <td style="${LH_CELL}">${logo('municipality-santa-cruz.png', 'Municipality of Santa Cruz')}</td>
      <td style="${LH_CELL}">${logo('barangay-tawiran.png', 'Barangay Tawiran')}</td>
      <td style="${LH_CELL}padding:0 16px;white-space:nowrap;${LH_TEXT}">
        <div style="font-weight:bold;">REPUBLIC OF THE PHILIPPINES</div>
        <div>PROVINCE OF MARINDUQUE</div>
        <div>MUNICIPALITY OF SANTA CRUZ</div>
        <div style="font-weight:bold;">BARANGAY TAWIRAN</div>
      </td>
      <td style="${LH_CELL}">${logo('sk-tawiran.png', 'Sangguniang Kabataan ng Tawiran')}</td>
      <td style="${LH_CELL}">${logo('bagong-pilipinas.png', 'Bagong Pilipinas')}</td>
    </tr>
  </table>
  <h2 style="font-family:'Times New Roman',Times,serif;text-align:center;margin:12px 0 10px;font-size:16px;font-weight:bold;">${heading}</h2>`;

export const signatoryBlock = (s = {}, defaults = {}) => `
  <table style="width:100%;margin-top:34px;border-collapse:collapse;">
    <tr>
      <td style="width:33%;vertical-align:top;">Prepared by:<br><br><br><b>${escHtml(s.preparedBy)}</b><br>${escHtml(s.preparedByTitle || defaults.preparedByTitle || 'SK Secretary')}</td>
      <td style="width:33%;vertical-align:top;">Recommending Approval:<br><br><br><b>${escHtml(s.recommendingApproval)}</b><br>${escHtml(s.recommendingApprovalTitle || 'SK Chairperson')}</td>
      <td style="width:33%;vertical-align:top;">Noted and Approved:<br><br><br><b>${escHtml(s.notedApproved)}</b><br>${escHtml(s.notedApprovedTitle || 'Punong Barangay')}</td>
    </tr>
  </table>`;

// ABYIP signatories: Prepared by (SK Secretary) · Certified by (SK Treasurer) · Approved by (SK Chairperson).
// ABYIPs saved before this format used Recommending Approval for the Chairperson — carry that over.
export const abyipSignatories = (s = {}) => ({
  preparedBy: s.preparedBy || '', preparedByTitle: s.preparedByTitle || 'SK Secretary',
  certifiedBy: s.certifiedBy || '', certifiedByTitle: s.certifiedByTitle || 'SK Treasurer',
  approvedBy: s.approvedBy ?? s.recommendingApproval ?? '', approvedByTitle: s.approvedByTitle || 'SK Chairperson',
});

export const abyipSignatoryBlock = (sig = {}) => {
  const s = abyipSignatories(sig);
  const cell = (label, name, title) => `<td style="width:33%;vertical-align:top;">${label}<br><br><br><b>${escHtml(name)}</b><br>${escHtml(title)}</td>`;
  return `
  <table style="width:100%;margin-top:34px;border-collapse:collapse;">
    <tr>${cell('Prepared by:', s.preparedBy, s.preparedByTitle)}${cell('Certified by:', s.certifiedBy, s.certifiedByTitle)}${cell('Approved by:', s.approvedBy, s.approvedByTitle)}</tr>
  </table>`;
};

// Opens a print window (Print → Save as PDF). Plans print landscape; sheets can ask for portrait.
export function printHtml(title, bodyHtml, { portrait = false } = {}) {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>@page{size:${portrait ? 'portrait' : 'landscape'};margin:12mm;}body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact;}tr{page-break-inside:avoid;}</style></head><body>${bodyHtml}</body></html>`);
  w.document.close(); w.focus();
  // Print once the logos have loaded (or after 3 s, so a slow image never blocks printing)
  const images = [...w.document.images].filter((i) => !i.complete);
  const loaded = Promise.all(images.map((i) => new Promise((r) => { i.onload = r; i.onerror = r; })));
  Promise.race([loaded, new Promise((r) => setTimeout(r, 3000))]).then(() => setTimeout(() => w.print(), 150));
  return true;
}

export function downloadExcel(filename, bodyHtml) {
  // Excel can't show web images offline (it draws broken boxes), so the logos stay in print only
  const sheet = bodyHtml.replace(/<img[^>]*>/g, '');
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body>${sheet}</body></html>`;
  const blob = new Blob(['﻿', html], { type: 'application/vnd.ms-excel' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
