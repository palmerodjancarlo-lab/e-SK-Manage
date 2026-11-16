// "Archive" shortcut for a page's header: opens that page's own tab in the Archive.
// Shown only to the roles that can open that archive (same as backend/controllers/archiveController.js).
import { Link, useLocation } from 'react-router-dom';
import { Archive } from 'lucide-react';
import { useAuth } from '../../context/auth-store';
import { cn } from '../../lib/utils';

const CHAIR = ['admin', 'sk_chairperson'];
const WHO = {
  funds: CHAIR, expenses: CHAIR, programs: CHAIR, reports: CHAIR, committees: CHAIR, users: CHAIR,
  meetings: [...CHAIR, 'sk_secretary', 'sk_treasurer', 'sk_kagawad'],
  announcements: [...CHAIR, 'sk_secretary'],
  rewards: [...CHAIR, 'sk_secretary'],
};

export default function ArchiveLink({ tab, className }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!WHO[tab]?.includes(user?.role)) return null;
  const base = pathname.startsWith('/admin') ? '/admin' : '/sk';
  return (
    <Link to={`${base}/archive?tab=${tab}`}
      className={cn('inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-surface px-5 text-sm font-semibold text-fg transition-colors hover:bg-surface2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40', className)}>
      <Archive className="h-4 w-4" aria-hidden="true" /> Archive
    </Link>
  );
}
