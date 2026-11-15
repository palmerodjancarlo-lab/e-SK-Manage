// The SK's award matrix ("Aktibong Kabataan"): what earns points, the recognition levels,
// and the printable list of members by level. The rules themselves live on the server.
import { useQuery } from '@tanstack/react-query';
import api from './api';
import { printHtml, downloadExcel, letterhead, escHtml as esc } from './reports';

export const useMatrix = () => useQuery({
  queryKey: ['award-matrix'],
  queryFn: async () => (await api.get('/points/matrix')).data,
  staleTime: 5 * 60 * 1000,
});

// Criteria an event or activity can count as (earned by attending)
export const eventCriteria = (matrix) => (matrix?.criteria || []).filter((c) => c.event);
export const criterionLabel = (matrix, key) => (matrix?.criteria || []).find((c) => c.key === key)?.label || '';
export const perLabel = (c) => `${c.points} / ${c.per}`;

// Level chip colours. The level name is always written out, so colour is never the only cue.
export const LEVEL_STYLE = {
  platinum: 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900',
  gold: 'bg-gold text-[#0F2740]',
  silver: 'bg-slate-300 text-slate-900',
  bronze: 'bg-orange-300 text-orange-950',
};

// What a member's standing means, in one line
export const standingText = (s) => {
  if (!s) return '';
  if (s.qualified) return `Qualified as ${s.levelLabel}`;
  if (s.level && !s.attendedAssembly) return `Has the points for ${s.levelLabel}, but has not attended a KK Assembly`;
  return 'Below 30 points — no recognition yet';
};

const standingsHtml = ({ year, standings, levels }) => {
  const B = 'border:1px solid #333;padding:3px 6px;';
  const th = (t, al = 'left') => `<th style="${B}background:#c0392b;color:#fff;text-align:${al};">${t}</th>`;
  const td = (v, al = 'left') => `<td style="${B}text-align:${al};">${v}</td>`;
  const rows = standings.map((s, i) => `<tr>${td(i + 1, 'center')}${td(esc(`${s.lastName}, ${s.firstName}`))}${td(esc(s.purok || ''))}${td(s.total, 'right')}${td(s.attendedAssembly ? 'Complied' : 'Not yet', 'center')}${td(esc(s.qualified ? s.levelLabel : s.level ? `${s.levelLabel} (not qualified)` : 'Non-Qualifying'))}${td('')}</tr>`).join('');
  const key = levels.map((l) => `<tr>${td(esc(l.label))}${td(`${l.min}${l.key === 'platinum' ? ' and above' : ''}`, 'center')}${td(esc(l.recognition))}</tr>`).join('');
  return `<div style="font-family:Arial,sans-serif;font-size:11px;color:#111;">
    ${letterhead(`KK MEMBER RECOGNITION — ${year}`)}
    <p style="text-align:center;margin:-4px 0 10px;">Aktibong Kabataan: KK Member Incentive and Reward Program · January 1 – December 31, ${year}</p>
    <table style="border-collapse:collapse;width:100%;"><thead><tr>${th('No.', 'center')}${th('Name')}${th('Sitio')}${th('Points', 'right')}${th('KK Assembly', 'center')}${th('Classification')}${th('Signature')}</tr></thead>
    <tbody>${rows || `<tr><td colspan="7" style="${B}">No members.</td></tr>`}</tbody></table>
    <p style="margin:10px 0 4px;">A KK member must attend at least one official KK Assembly during the year to qualify for any recognition.</p>
    <table style="border-collapse:collapse;margin-bottom:6px;"><thead><tr>${th('Classification')}${th('Points', 'center')}${th('Recognition')}</tr></thead><tbody>${key}</tbody></table>
    <table style="width:100%;margin-top:30px;"><tr>
      <td style="width:50%;">Prepared by:<br><br><br>______________________________<br>SK Secretary</td>
      <td style="width:50%;">Approved by:<br><br><br>______________________________<br>SK Chairperson</td>
    </tr></table>
  </div>`;
};

export const printStandings = (data) => printHtml(`KK Member Recognition ${data.year}`, standingsHtml(data), { portrait: true });
export const downloadStandings = (data) => downloadExcel(`KK_Member_Recognition_${data.year}.xls`, standingsHtml(data));
