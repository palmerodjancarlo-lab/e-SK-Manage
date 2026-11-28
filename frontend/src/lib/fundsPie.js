// lib/fundsPie.js — the colours and numbers programs get in the members' funds pie
// (components/finance/FundsPie.jsx), so the list below the pie can match them.
export const PIE_COLORS = ['rgb(var(--series-1))', 'rgb(var(--series-2))', 'rgb(var(--series-3))', 'rgb(var(--chart-1))', 'rgb(var(--gold))'];
export const MAX_PIE_PROGRAMS = PIE_COLORS.length;
export const pieMark = (i) => (i < MAX_PIE_PROGRAMS ? { n: i + 1, color: PIE_COLORS[i] } : null);
// Text on a slice colour: dark on the sun-yellow, white on the others
export const markText = (color) => (color.includes('gold') ? 'rgb(var(--gold-fg))' : 'white');
