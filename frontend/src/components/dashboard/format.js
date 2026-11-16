// Number and greeting helpers shared by the console dashboards
export const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const pesoShort = (n) => {
  const v = Number(n || 0);
  if (v >= 1e6) return `₱${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `₱${Math.round(v / 1e3)}k`;
  return `₱${Math.round(v)}`;
};
export const num = (n) => Number(n || 0).toLocaleString('en-PH');
export const greeting = (h) => (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');
