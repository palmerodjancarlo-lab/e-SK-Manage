// lib/landingContent.js — the public landing page's editable content.
// The server is the source of truth (GET /settings/landing merges the SK Chairperson's edits over
// backend/config/landingDefaults.js). These defaults are the same text, used only until the server
// answers or if it can't be reached. Change both files together.
import { useQuery } from '@tanstack/react-query';
import api from './api';

export const LANDING_DEFAULTS = {
  hero: {
    image: '',
    overlay: 65,
    headline: 'Kabataang Tawiran, kaagapay sa kaunlaran.',
    highlight: 'kaagapay',
    subtitle: 'The Sangguniang Kabataan of Barangay Tawiran. Join SK activities, follow every program, and see how the youth fund is spent.',
    ctaLabel: 'Register as a member',
    secondaryLabel: 'See the programs',
  },
  history: {
    show: true,
    quote: 'Providing opportunities for young people to participate in local governance and community development.',
    quoteHighlight: 'local governance',
    title: 'History of the Sangguniang Kabataan',
    place: 'Barangay Tawiran, Santa Cruz, Marinduque',
    paragraphs: [
      'The Sangguniang Kabataan (SK) of Barangay Tawiran, Santa Cruz, Marinduque, serves as the representative body of the youth, providing opportunities for young people to participate in local governance and community development.',
      'Established under the Local Government Code of 1991 and strengthened through Republic Act No. 10742, as amended by Republic Act No. 11768, the SK continues to promote youth empowerment, leadership, volunteerism, and active participation.',
      'Through its various programs and activities, the SK of Barangay Tawiran remains committed to addressing the needs of the Katipunan ng Kabataan and developing responsible young leaders who contribute to the progress and development of the barangay.',
    ],
    timeline: [
      { year: '1991', name: 'Local Government Code', note: 'Republic Act No. 7160' },
      { year: '2016', name: 'SK Reform Act', note: 'Republic Act No. 10742' },
      { year: '2022', name: 'Amendments to the SK Reform Act', note: 'Republic Act No. 11768' },
    ],
  },
  programs: {
    show: true,
    title: 'What the SK is doing for the youth',
    description: 'Programs the SK is carrying out for the kabataan of Tawiran. Members can open each one to see its updates, photos and spending.',
  },
  updates: { show: true, title: 'Coming up', noticesTitle: 'Notices' },
  council: { show: true, title: 'Serving Barangay Tawiran', description: 'Elected by the Katipunan ng Kabataan to serve the youth of Tawiran.' },
  join: {
    show: true,
    title: 'Aged 15 to 30 and living in Tawiran?',
    text: 'Register online from any phone. Have an email address you can open and a photo of a valid ID or residency document ready.',
    perks: [
      'Check in to activities with a QR code',
      "Earn points toward the SK's yearly recognition",
      "See the SK's approved budget and spending",
      'Follow every program from plan to completion',
    ],
  },
  contact: {
    show: true,
    title: 'Reach the SK office',
    description: 'For questions about programs, membership or other SK concerns.',
    note: "The SK's yearly work follows the Comprehensive Barangay Youth Development Plan (CBYDP) and the Annual Barangay Youth Investment Program (ABYIP).",
  },
};

export const useLanding = () => {
  const q = useQuery({
    queryKey: ['landing'],
    retry: false,
    staleTime: 60_000,
    queryFn: async () => (await api.get('/settings/landing')).data,
  });
  return { content: q.data?.landing || LANDING_DEFAULTS, edited: !!q.data?.edited, loading: q.isLoading };
};

// Split `text` around the first case-insensitive match of `part` → [before, match, after].
// No match (or no part) → [text, '', ''], so the line renders plainly.
export function splitHighlight(text = '', part = '') {
  const p = (part || '').trim();
  if (!p) return [text, '', ''];
  const i = text.toLowerCase().indexOf(p.toLowerCase());
  if (i < 0) return [text, '', ''];
  return [text.slice(0, i), text.slice(i, i + p.length), text.slice(i + p.length)];
}
