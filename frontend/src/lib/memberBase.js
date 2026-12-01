// Where the members' pages live: /kabataan for KK members, or /admin|/sk/transparency when an officer
// opens "What members see" (the same pages, read-only, inside the console)
import { useLocation } from 'react-router-dom';

export function useMemberBase() {
  const { pathname } = useLocation();
  const m = pathname.match(/^\/(admin|sk)\/transparency/);
  const base = m ? `/${m[1]}/transparency` : '/kabataan';
  // the list of programs: a tab of the preview for officers, its own page for members
  return { base, preview: !!m, programs: m ? `${base}?tab=programs` : `${base}/programs` };
}
