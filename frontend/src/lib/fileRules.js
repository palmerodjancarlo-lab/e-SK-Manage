// lib/fileRules.js — which files each upload takes, shown BEFORE choosing a file (the ISO evaluator)
// and checked before anything is sent. They match what the server accepts (backend/controllers/
// uploadController.js: JPG, PNG, WebP, HEIC and PDF; 10 MB for receipts, IDs and photos, 5 MB for
// program documents and the signed Annual Budget).

const PHOTO = ['jpg', 'jpeg', 'png', 'webp'];
const HEIC = ['heic', 'heif'];
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf' };

const rule = (exts, types, maxMb) => ({
  exts,
  types,
  maxMb,
  // what the file picker shows: the extensions plus their types (phones match on the type)
  accept: [...new Set([...exts.map((e) => `.${e}`), ...exts.map((e) => MIME[e]).filter(Boolean)])].join(','),
});

export const FILE_RULES = {
  receipt: rule([...PHOTO, ...HEIC, 'pdf'], 'PDF, JPG, PNG, WebP or HEIC (iPhone photo)', 10),
  id: rule([...PHOTO, ...HEIC, 'pdf'], 'PDF, JPG, PNG, WebP or HEIC (iPhone photo)', 10),
  document: rule(['pdf', ...PHOTO], 'PDF, JPG, PNG or WebP', 5),
  photo: rule([...PHOTO, ...HEIC], 'JPG, PNG, WebP or HEIC (iPhone photo)', 10),
  profilePhoto: rule(PHOTO, 'JPG, PNG or WebP', 10), // cropped in the browser, so HEIC can't be used
  landingPhoto: rule(PHOTO, 'JPG, PNG or WebP', 10),
  roster: rule(['xlsx', 'xls', 'csv', 'pdf'], 'Excel (XLSX or XLS), CSV or PDF', null),
};

// "Accepted: PDF, JPG, PNG or WebP · up to 5 MB"
export const fileRuleText = (r) => `Accepted: ${r.types}${r.maxMb ? ` · up to ${r.maxMb} MB` : ''}`;

const extOf = (name = '') => (name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();

// Why this file can't be used here, or null when it can
export function fileProblem(file, r) {
  if (!file) return null;
  const ext = extOf(file.name);
  const ok = r.exts.includes(ext) || (!ext && r.exts.some((e) => MIME[e] && MIME[e] === file.type));
  if (!ok) return `“${file.name}” can’t be used here. ${fileRuleText(r)}.`;
  if (r.maxMb && file.size > r.maxMb * 1024 * 1024) {
    return `That file is ${(file.size / 1048576).toFixed(1)} MB; the limit is ${r.maxMb} MB. Try a smaller photo or scan.`;
  }
  return null;
}
