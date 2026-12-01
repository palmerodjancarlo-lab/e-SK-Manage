// The SK's announcements for KK members: a list (pinned first) and the full post in a window.
// Used on the member Home and Events pages. Archived (History) posts are left out.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/auth-store';
import { useConfirm } from '../../context/confirm-store';
import { Megaphone, Calendar, Link2, CalendarClock, Clock, MapPin, Star, HandHeart, ClipboardList, Activity, Pin, UserPlus, CheckCircle2 } from 'lucide-react';
import api from '../../lib/api';
import { memberStageLabel as statusLabel } from '../../lib/programs';
import { Spinner, Badge, Button, EmptyState, Modal } from '../ui';
import { cn, timeAgo } from '../../lib/utils';
import { AnnRow, AnnToolbar } from './AnnCard';
import { Pager } from '../programs/ProgramList';
import { useLists, withCurrent } from '../../lib/lists';

const fmtDate = (d) => new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
const fmtDateLong = (d) => new Date(d).toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });
const fmtEvent = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : '');
const srcLabel = (t) => (t === 'meeting' ? 'Event' : t === 'program' ? 'Program' : null);
const metaSummary = (meta) => {
  if (!meta || !meta.kind) return '';
  if (meta.kind === 'meeting') return [fmtDate(meta.date), meta.time, meta.venue].filter(Boolean).join(' · ');
  if (meta.kind === 'program') return [meta.status && `Status: ${statusLabel(meta.status)}`, meta.startDate ? `Starts ${fmtDate(meta.startDate)}` : ''].filter(Boolean).join(' · ');
  return '';
};

function MetaBlock({ meta }) {
  if (!meta || !meta.kind) return null;
  const rows = [];
  if (meta.kind === 'meeting') {
    if (meta.date) rows.push({ k: 'Date', icon: <Calendar className="h-4 w-4" />, v: fmtEvent(meta.date) });
    if (meta.time) rows.push({ k: 'Time', icon: <Clock className="h-4 w-4" />, v: meta.time });
    if (meta.venue) rows.push({ k: 'Venue', icon: <MapPin className="h-4 w-4" />, v: meta.venue });
    if (meta.points) rows.push({ k: 'Reward', icon: <Star className="h-4 w-4" />, v: `${meta.points} points via QR check-in` });
    if (meta.volunteerRole) rows.push({ k: 'Volunteers', icon: <HandHeart className="h-4 w-4" />, v: meta.volunteerRole });
  } else if (meta.kind === 'program') {
    if (meta.status) rows.push({ k: 'Status', icon: <Activity className="h-4 w-4" />, v: statusLabel(meta.status) });
    if (meta.startDate) rows.push({ k: 'Starts', icon: <Calendar className="h-4 w-4" />, v: fmtEvent(meta.startDate) });
  }
  if (!rows.length && !meta.agenda) return null;
  return (
    <div className="space-y-3">
      {rows.length > 0 && (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {rows.map((r) => (
            <div key={r.k} className="flex items-center gap-3 px-3.5 py-2.5">
              <span className="text-muted">{r.icon}</span>
              <span className="w-24 shrink-0 text-xs font-bold uppercase tracking-wide text-muted">{r.k}</span>
              <span className="flex-1 text-sm font-medium text-fg">{r.v}</span>
            </div>
          ))}
        </div>
      )}
      {meta.agenda && (
        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted"><ClipboardList className="h-3.5 w-3.5" /> Agenda</p>
          <p className="whitespace-pre-wrap rounded-xl bg-surface2/60 p-3 text-sm leading-relaxed text-fg">{meta.agenda}</p>
        </div>
      )}
    </div>
  );
}

// Age in years today (same rule as the server)
const ageOf = (birth) => {
  if (!birth) return null;
  const b = new Date(birth), t = new Date();
  return t.getFullYear() - b.getFullYear() - ((t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) ? 1 : 0);
};

// Register for what the announcement is about (e.g. the Liga); name, age and sitio come from the profile
function SignUp({ ann }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const isMember = user?.role === 'kabataan';
  const done = () => qc.invalidateQueries({ queryKey: ['announcements'] });
  const reg = useMutation({
    mutationFn: () => api.post(`/announcements/${ann._id}/register`),
    onSuccess: (r) => { toast.success(r.data.message || 'You are registered.'); done(); },
    onError: (e) => { toast.error(e.response?.data?.message || 'Could not register.'); done(); },
  });
  const cancel = useMutation({
    mutationFn: () => api.delete(`/announcements/${ann._id}/register`),
    onSuccess: (r) => { toast.success(r.data.message || 'Cancelled.'); done(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not cancel.'),
  });
  const r = ann.registration || {};
  const age = ageOf(user?.birthDate);
  const until = r.closesAt ? `Registration until ${fmtDateLong(r.closesAt)}` : '';
  const slots = r.limit ? `${ann.registeredCount || 0} of ${r.limit} slots taken` : `${ann.registeredCount || 0} registered`;

  return (
    <div className={cn('rounded-xl border p-4', ann.registered ? 'border-success/40 bg-success/5' : 'border-primary/30 bg-primary/5')}>
      <p className="flex items-center gap-2 text-sm font-bold text-fg">
        {ann.registered ? <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-success" /> : <UserPlus aria-hidden="true" className="h-4 w-4 text-primary" />}
        {ann.registered ? 'You are registered' : ann.registrationClosed ? 'Registration is closed' : 'Registration'}
      </p>
      <p className="mt-0.5 text-xs text-muted">{[until, slots].filter(Boolean).join(' · ')}</p>
      {isMember && !ann.registered && !ann.registrationClosed && (
        <>
          <p className="mt-3 text-sm text-fg">The SK Secretary will receive: <b>{`${user?.firstName || ''} ${user?.lastName || ''}`.trim()}</b>{age != null ? <> · <b>{age} years old</b></> : ''}{user?.purok ? <> · <b>{user.purok}</b></> : ''}</p>
          <p className="text-xs text-subtle">From your profile. If something is wrong, update your profile first.</p>
          <Button className="mt-3" loading={reg.isPending} onClick={() => reg.mutate()}><UserPlus className="h-4 w-4" /> Register</Button>
        </>
      )}
      {isMember && ann.registered && !ann.registrationClosed && (
        <Button className="mt-3" size="sm" variant="ghost" loading={cancel.isPending}
          onClick={async () => { if (await confirm({ title: 'Cancel your registration?', message: `You will be removed from the list for “${ann.title}”. You can register again while it is open.`, confirmLabel: 'Cancel registration', danger: true })) cancel.mutate(); }}>
          Cancel my registration
        </Button>
      )}
    </div>
  );
}

function AnnDetail({ ann, onClose }) {
  if (!ann) return null;
  const signUps = !!(ann.registration?.open || ann.registration?.closesAt);
  const src = srcLabel(ann.sourceType);
  return (
    <Modal open onClose={onClose} size="md" title={ann.title}
      footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default">{ann.category}</Badge>
          {ann.isPinned && <Badge variant="primary">Pinned</Badge>}
          {src && <Badge variant="info"><Link2 className="h-3 w-3" /> {src}</Badge>}
        </div>
        {ann.content && <p className="whitespace-pre-wrap text-sm leading-relaxed text-fg">{ann.content}</p>}
        <MetaBlock meta={ann.meta} />
        {signUps && <SignUp ann={ann} />}
        <div className="flex items-center gap-2 border-t border-border pt-3 text-xs text-subtle">
          <CalendarClock className="h-4 w-4" />
          <span>{ann.author ? `Posted by ${ann.author.firstName} ${ann.author.lastName} · ` : ''}{fmtDateLong(ann.createdAt)}</span>
        </div>
      </div>
    </Modal>
  );
}

const PAGE = 10;

// limit: how many to show in the short list. full: the Events page's Announcements tab, with search,
// category and order, the same cards the officers see (without their tools), and page numbers.
// preview: the member Home, the latest few of those cards (pinned first), without the search.
// compact: the member Home's news tile, the latest few as short rows (title, category, when) that open the post.
export default function AnnouncementFeed({ limit, full = false, preview, compact, className }) {
  const [detailId, setDetailId] = useState(null);
  const q = useQuery({ queryKey: ['announcements'], queryFn: async () => (await api.get('/announcements')).data.announcements });
  const all = (q.data || []).filter((a) => a.category !== 'History')
    .sort((a, b) => Number(!!b.isPinned) - Number(!!a.isPinned));
  const feed = limit ? all.slice(0, limit) : all;
  if (compact) {
    if (q.isLoading) return <div className="h-40 animate-pulse rounded-lg bg-surface2" />;
    if (!all.length) return <p className="py-6 text-center text-sm text-muted">News from the SK will appear here.</p>;
    const latest = [...all].sort((x, y) => (Number(!!y.isPinned) - Number(!!x.isPinned)) || (new Date(y.createdAt) - new Date(x.createdAt))).slice(0, compact);
    return (
      <>
        <ul className="divide-y divide-border">
          {latest.map((a) => (
            <li key={a._id}>
              <button type="button" onClick={() => setDetailId(a._id)}
                className="group flex w-full items-start gap-3 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-fg group-hover:text-primary">{a.isPinned && <Pin aria-label="Pinned" className="mr-1 inline h-3.5 w-3.5 text-primary" />}{a.title}</span>
                  <span className="mt-0.5 block truncate text-sm text-muted">{a.content || a.category}</span>
                </span>
                <span className="shrink-0 pt-0.5 text-right text-xs text-subtle">
                  <span className="block font-semibold text-muted">{a.category}</span>
                  {timeAgo(a.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <AnnDetail ann={all.find((a) => a._id === detailId)} onClose={() => setDetailId(null)} />
      </>
    );
  }
  if (full || preview) return <FullFeed all={all} loading={q.isLoading} preview={preview} detail={all.find((a) => a._id === detailId)} onOpen={setDetailId} onClose={() => setDetailId(null)} />;

  return (
    <div className={className}>
      {q.isLoading ? <div className="flex justify-center py-8" role="status"><Spinner className="h-6 w-6 text-primary" /><span className="sr-only">Loading…</span></div>
        : feed.length === 0 ? <EmptyState icon={Megaphone} title="Nothing yet" description="News from the SK will appear here." />
        : (
          <ul className={cn('-mx-2 divide-y divide-border')}>
            {feed.map((a) => (
              <li key={a._id}>
                <button type="button" onClick={() => setDetailId(a._id)}
                  className="w-full rounded-lg px-2 py-3 text-left transition-colors hover:bg-surface2/60">
                  <div className="flex items-start gap-2">
                    <p className="flex-1 text-sm font-semibold text-fg sm:text-base">{a.title}</p>
                    {a.isPinned && <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-primary"><Pin aria-hidden="true" className="h-3 w-3" /> Pinned</span>}
                  </div>
                  <p className="text-xs text-subtle">{a.category} · <time dateTime={a.createdAt}>{timeAgo(a.createdAt)}</time></p>
                  {a.registered ? <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-success"><CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" /> You are registered</p>
                    : a.registration?.open && !a.registrationClosed && <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary"><UserPlus aria-hidden="true" className="h-3.5 w-3.5" /> Registration open. Tap to register.</p>}
                  <p className="line-clamp-1 text-[13px] text-muted sm:line-clamp-2 sm:text-sm">{a.content}</p>
                  {metaSummary(a.meta) && (
                    <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-primary">
                      <Calendar aria-hidden="true" className="h-3.5 w-3.5" /> {metaSummary(a.meta)}
                    </p>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      <AnnDetail ann={all.find((a) => a._id === detailId)} onClose={() => setDetailId(null)} />
    </div>
  );
}

function FullFeed({ all, loading, preview, detail, onOpen, onClose }) {
  const lists = useLists(); // the SK's lists (Maintenance)
  const [now] = useState(() => Date.now());
  const [term, setTerm] = useState('');
  const [cat, setCat] = useState('All');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const t = term.trim().toLowerCase();
  const shown = all
    .filter((a) => cat === 'All' || a.category === cat)
    .filter((a) => !t || `${a.title} ${a.content}`.toLowerCase().includes(t))
    .sort((x, y) => (Number(!!y.isPinned) - Number(!!x.isPinned)) || (sort === 'oldest' ? 1 : -1) * (new Date(x.createdAt) - new Date(y.createdAt)));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const safePage = Math.min(page, pages);
  const cats = withCurrent(lists.announcementCategories.filter((c) => c !== 'History'), all.map((a) => a.category)).filter((c) => c !== 'History' && all.some((a) => a.category === c)).map((c) => [c, all.filter((a) => a.category === c).length]);

  if (loading) return <div className="flex justify-center py-8" role="status"><Spinner className="h-6 w-6 text-primary" /><span className="sr-only">Loading…</span></div>;
  if (!all.length) return <div className="rounded-2xl border border-border/80 bg-surface p-6"><EmptyState icon={Megaphone} title="Nothing yet" description="News from the SK will appear here." /></div>;
  if (preview) {
    const latest = [...all].sort((x, y) => (Number(!!y.isPinned) - Number(!!x.isPinned)) || (new Date(y.createdAt) - new Date(x.createdAt))).slice(0, preview);
    return (
      <>
        <ul className="space-y-3">
          {latest.map((a) => <AnnRow key={a._id} a={a} now={now} member summary={metaSummary(a.meta)} labelOf={statusLabel} onOpen={() => onOpen(a._id)} />)}
        </ul>
        <AnnDetail ann={detail} onClose={onClose} />
      </>
    );
  }
  return (
    <section aria-label="Announcements" className="space-y-4">
      <AnnToolbar q={term} onQ={(v) => { setTerm(v); setPage(1); }} cat={cat} onCat={(v) => { setCat(v); setPage(1); }}
        cats={cats} sort={sort} onSort={(v) => { setSort(v); setPage(1); }} />
      {shown.length === 0 ? (
        <div className="rounded-2xl border border-border/80 bg-surface p-6"><EmptyState icon={Megaphone} title="No announcements match" description="Try other words or another category." /></div>
      ) : (
        <>
          <ul className="space-y-3">
            {shown.slice((safePage - 1) * PAGE, safePage * PAGE).map((a) => (
              <AnnRow key={a._id} a={a} now={now} member summary={metaSummary(a.meta)} labelOf={statusLabel} onOpen={() => onOpen(a._id)} />
            ))}
          </ul>
          <Pager page={safePage} pages={pages} total={shown.length} size={PAGE} onPage={setPage} noun="announcements" />
        </>
      )}
      <AnnDetail ann={detail} onClose={onClose} />
    </section>
  );
}
