// cspell:words kabataan Tawiran Barangay
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Archive as ArchiveIcon, Plus, Pin, PinOff, Pencil, Megaphone, Link2, Calendar, CalendarDays, CalendarClock, Clock, MapPin, Star, HandHeart, ClipboardList, Activity, Search, UserPlus, Users, Eye, ArrowRight, Trophy, Lightbulb, FolderKanban, Briefcase, BellRing, History as HistoryIcon } from 'lucide-react';
import api from '../../lib/api';
import { statusLabel } from '../../lib/programs';
import {
  PageHeader, Card, CardContent, Spinner, Badge, Button, Input, Textarea, Select,
  Modal, EmptyState, Avatar, IconButton,
} from '../../components/ui';
import { timeAgo, localDateInput } from '../../lib/utils';
import { useAuth } from '../../context/auth-store';
import { isHead } from '../../lib/roles';
import ArchiveLink from '../../components/ui/ArchiveLink';
import RegistrationList from '../../components/announcements/RegistrationList';
import { AnnRow, AnnToolbar } from '../../components/announcements/AnnCard';
import PageBand from '../../components/ui/PageBand';
import { Pager } from '../../components/programs/ProgramList';
import { useLists, withCurrent } from '../../lib/lists';

// Categories a person can post manually. "Programs" and "History" are managed by the
// system (auto-posted from a PPA, or archived when an event ends) — never hand-picked.

// Announcements that take (or took) sign-ups
const takesSignUps = (a) => !!(a.registration?.open || a.registration?.closesAt || a.registeredCount);
const fmt = (d) => new Date(d).toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });
const fmtEvent = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : '');
const fmtShort = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const sourceLabel = (t) => (t === 'meeting' ? 'Event' : t === 'program' ? 'Program' : null);
const metaSummary = (meta) => {
  if (!meta || !meta.kind) return '';
  if (meta.kind === 'meeting') return [fmtShort(meta.date), meta.time, meta.venue].filter(Boolean).join(' · ');
  if (meta.kind === 'program') return [meta.status && `Status: ${statusLabel(meta.status)}`, meta.startDate ? `Starts ${fmtShort(meta.startDate)}` : ''].filter(Boolean).join(' · ');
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

const PAGE = 10;

export default function Announcements() {
  const lists = useLists(); // the SK's lists (Maintenance)
  const qc = useQueryClient();
  const { user } = useAuth();
  const canManage = isHead(user?.role) || user?.role === 'sk_secretary';
  // SK Members post too, and edit or archive only their own (the server checks the same)
  const member = user?.role === 'sk_kagawad';
  const canPost = canManage || member;
  const canEdit = (a) => canManage || (member && String(a.author?._id || a.author) === String(user?._id));

  const [filter, setFilter] = useState('All');
  const [q, setQ] = useState('');
  const [now] = useState(() => Date.now());
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);  // {mode, data}
  const [detail, setDetail] = useState(null); // announcement being viewed
  const [del, setDel] = useState(null);
  const [regsOf, setRegsOf] = useState(null); // announcement whose sign-up list is open

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['announcements'],
    queryFn: async () => (await api.get('/announcements')).data.announcements,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['announcements'] });

  const pinM = useMutation({
    mutationFn: (id) => api.put(`/announcements/${id}/pin`),
    onSuccess: refresh,
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const delM = useMutation({
    mutationFn: (id) => api.delete(`/announcements/${id}`),
    onSuccess: () => { toast.success('Announcement moved to the Archive.'); setDel(null); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });

  // only the categories that have posts
  const order = lists.announcementCategories;
  const cats = useMemo(() => {
    const present = new Set(items.map((a) => a.category));
    return withCurrent(order, [...present]).filter((c) => present.has(c));
  }, [items, order]);

  const term = q.trim().toLowerCase();
  const countOf = (c) => (c === 'All' ? items.length : items.filter((a) => a.category === c).length);
  // pinned first, then by when they were posted
  const shown = (filter === 'All' ? items : items.filter((a) => a.category === filter))
    .filter((a) => !term || `${a.title} ${a.content}`.toLowerCase().includes(term))
    .sort((x, y) => (y.isPinned - x.isPinned) || (sort === 'oldest' ? 1 : -1) * (new Date(x.createdAt) - new Date(y.createdAt)));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const safePage = Math.min(page, pages);
  const pageRows = shown.slice((safePage - 1) * PAGE, safePage * PAGE);
  const pinnedCount = items.filter((a) => a.isPinned).length;
  const openSignUps = items.filter((a) => takesSignUps(a) && !a.registrationClosed).length;
  const newOne = () => setModal({ mode: 'create', data: {} });

  return (
    <>
      <PageBand title="Announcements"
        facts={[
          `${items.length} ${items.length === 1 ? 'post' : 'posts'}`,
          pinnedCount ? `${pinnedCount} pinned` : null,
          openSignUps ? `${openSignUps} taking sign-ups` : null,
          items[0] ? `Last posted ${timeAgo([...items].sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt))[0].createdAt)}` : null,
        ]}
        actions={canPost ? <>{canManage && <ArchiveLink tab="announcements" />}<Button className="bg-gold text-gold-fg hover:brightness-95" onClick={newOne}><Plus className="h-4 w-4" /> New announcement</Button></> : null} />

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner className="h-7 w-7 text-primary" /></div>
      ) : items.length === 0 ? (
        <EmptyState icon={Megaphone} title="No announcements yet"
          description={canPost ? 'Post updates the kabataan will see on their home page.' : 'Announcements will appear here.'}
          action={canPost ? <Button onClick={newOne}><Plus className="h-4 w-4" /> New announcement</Button> : null} />
      ) : (
        <section aria-label="Announcements" className="space-y-4">
          <AnnToolbar q={q} onQ={(v) => { setQ(v); setPage(1); }} cat={filter} onCat={(v) => { setFilter(v); setPage(1); }}
            cats={cats.map((c) => [c, countOf(c)])} sort={sort} onSort={(v) => { setSort(v); setPage(1); }} />

          {shown.length === 0 ? (
            <div className="rounded-2xl border border-border/80 bg-surface p-6">
              <EmptyState icon={Megaphone} title="No announcements match" description="Try other words or another category." />
            </div>
          ) : (
            <>
              <ul className="space-y-3">
                {pageRows.map((a) => (
                  <AnnRow key={a._id} a={a} now={now} summary={metaSummary(a.meta)} onOpen={() => setDetail(a)} tools={[
                    { label: 'Read', icon: Eye, onClick: () => setDetail(a) },
                    { label: a.isPinned ? 'Unpin' : 'Pin to the top', icon: a.isPinned ? PinOff : Pin, onClick: () => pinM.mutate(a._id), hidden: !canManage },
                    { label: 'See sign-ups', icon: Users, onClick: () => setRegsOf(a._id), hidden: !(canPost && takesSignUps(a)) },
                    // posts made by the system follow their event or program, so they can't be edited here
                    { label: 'Edit', icon: Pencil, onClick: () => setModal({ mode: 'edit', data: a }), hidden: !(canEdit(a) && a.sourceType === 'manual') },
                    { label: 'Move to Archive', icon: ArchiveIcon, onClick: () => setDel(a), danger: true, hidden: !(canEdit(a) && a.sourceType === 'manual') },
                  ]} onSignUps={canPost && takesSignUps(a) ? () => setRegsOf(a._id) : null} />
                ))}
              </ul>
              <Pager page={safePage} pages={pages} total={shown.length} size={PAGE} onPage={setPage} noun="announcements" />
            </>
          )}
        </section>
      )}

      {modal && <AnnForm modal={modal} onClose={() => setModal(null)} onDone={() => { setModal(null); refresh(); }} />}

      <AnnDetail ann={detail} onClose={() => setDetail(null)} />
      {regsOf && <RegistrationList announcementId={regsOf} onClose={() => setRegsOf(null)} pointsTo={`${isHead(user?.role) ? '/admin' : '/sk'}/rewards?tab=award&list=${regsOf}`} />}

      <Modal
        open={!!del}
        onClose={() => setDel(null)}
        title="Remove announcement"
        footer={<><Button variant="ghost" onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" loading={delM.isPending} onClick={() => delM.mutate(del._id)}>Move to Archive</Button></>}
      >
        <p className="text-sm text-muted">“{del?.title}” moves to the Archive. You can restore it from there.</p>
      </Modal>
    </>
  );
}

function AnnDetail({ ann, onClose }) {
  if (!ann) return null;
  const src = sourceLabel(ann.sourceType);
  return (
    <Modal open onClose={onClose} size="md" title={ann.title}
      footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="primary">{ann.category}</Badge>
          {ann.isPinned && <Badge variant="accent"><Pin className="h-3 w-3" /> Pinned</Badge>}
          {src && <Badge variant="info"><Link2 className="h-3 w-3" /> From {src}</Badge>}
        </div>

        {ann.content && <p className="whitespace-pre-wrap text-sm leading-relaxed text-fg">{ann.content}</p>}

        <MetaBlock meta={ann.meta} />

        <div className="flex items-center gap-2 border-t border-border pt-3 text-xs text-subtle">
          <CalendarClock className="h-4 w-4" />
          <span>Posted by {ann.author?.firstName} {ann.author?.lastName} · {fmt(ann.createdAt)}</span>
        </div>

        {src && (
          <p className="rounded-lg bg-surface2/60 px-3 py-2 text-xs text-muted">
            This announcement was posted automatically from a {src.toLowerCase()}. It updates and is removed together with that {src.toLowerCase()}.
          </p>
        )}
      </div>
    </Modal>
  );
}

function AnnForm({ modal, onClose, onDone }) {
  const lists = useLists(); // the SK's lists (Maintenance)
  const isEdit = modal.mode === 'edit';
  const d = modal.data;
  const [form, setForm] = useState({
    title: d.title || '', content: d.content || '', category: d.category || 'General',
    regOpen: !!d.registration?.open, regCloses: d.registration?.closesAt ? String(d.registration.closesAt).slice(0, 10) : '', regLimit: d.registration?.limit || '',
  });
  const today = localDateInput();
  const on = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  const m = useMutation({
    mutationFn: (p) => (isEdit ? api.put(`/announcements/${d._id}`, p) : api.post('/announcements', p)),
    onSuccess: () => { toast.success(isEdit ? 'Updated.' : 'Posted.'); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const submit = (e) => {
    e.preventDefault();
    if (!form.title || !form.content) return toast.error('Title and content are required.');
    if (form.regOpen && form.regCloses && form.regCloses < today) return toast.error('The last day to register can’t be in the past.');
    m.mutate({
      title: form.title, content: form.content, category: form.category,
      registration: { open: form.regOpen, closesAt: form.regOpen ? form.regCloses || null : (d.registration?.closesAt || null), limit: Number(form.regLimit) || 0 },
    });
  };
  // If editing a post whose category is system-only, keep it selectable so it isn't lost.
  const cats = withCurrent(lists.postableAnnouncementCategories, form.category);
  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? 'Edit announcement' : 'New announcement'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>Save</Button></>}
    >
      <form onSubmit={submit} className="space-y-4">
        <Input label="Title" name="title" value={form.title} onChange={on} />
        <Select label="Category" name="category" value={form.category} onChange={on}>
          {cats.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
        <Textarea label="Content" name="content" value={form.content} onChange={on} rows={5} />
        {/* Sign-ups from the announcement (e.g. the Liga). Name, age and sitio come from each member's profile. */}
        <div className="space-y-3 rounded-xl border border-border p-3">
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--primary))]" checked={form.regOpen} onChange={(e) => setForm((f) => ({ ...f, regOpen: e.target.checked }))} />
            <span className="text-sm">
              <span className="font-semibold text-fg">Members can register</span>
              <span className="block text-xs text-muted">For sign-ups like the Liga. Members tap Register; their name, age and sitio are taken from their profile. The list goes to the SK Secretary.</span>
            </span>
          </label>
          {form.regOpen && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Last day to register (optional)" name="regCloses" type="date" min={today} value={form.regCloses} onChange={on} />
              <Input label="Slots (empty = no limit)" name="regLimit" type="number" min="1" max="5000" value={form.regLimit} onChange={on} placeholder="e.g. 96" />
            </div>
          )}
          {isEdit && d.registration?.open && !form.regOpen && <p className="text-xs text-warning">Registration will close. Members already registered stay on the list.</p>}
        </div>
      </form>
    </Modal>
  );
}