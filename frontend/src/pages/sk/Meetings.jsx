// src/pages/sk/Meetings.jsx — SK meetings & events management
// cspell:words kabataan kagawad Tawiran saloobin checkins barangay
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { QRCodeCanvas } from 'qrcode.react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Archive as ArchiveIcon,
  Plus, Pencil, Trash2, QrCode, Users, MessageSquare, CalendarDays, MapPin, Star, Power, X, HandHeart, Clock, FileText,
} from 'lucide-react';
import MinutesModal from '../../components/events/MinutesModal';
import AttendancePanel from '../../components/events/AttendancePanel';
import OfficialCheckIn from '../../components/events/OfficialCheckIn';
import { useAuth } from '../../context/auth-store';
import { ROLES } from '../../lib/roles';
import AudiencePicker from '../../components/events/AudiencePicker';
import { audienceText } from '../../lib/audience';
import MoreOptions from '../../components/ui/MoreOptions';
import api from '../../lib/api';
import CriterionSelect from '../../components/points/CriterionSelect';
import {
  PageHeader, Card, CardContent, Spinner, Badge, Button, Input, Textarea, Select, Modal, EmptyState, Avatar, IconButton,
} from '../../components/ui';
import { cn, localDateInput } from '../../lib/utils';
import { combineDateTime, timeInputOf, timeTextOf, qrDay, whenText } from '../../lib/events';
import TimeSelect from '../../components/events/TimeSelect';
import DateTile from '../../components/events/DateTile';
import EventCalendar from '../../components/events/EventCalendar';
import { EventRow, RecentRow, MinutesNote, SectionBar, ViewTabs } from '../../components/events/EventRow';
import PageBand from '../../components/ui/PageBand';
import { Pager } from '../../components/programs/ProgramList';
import ArchiveLink from '../../components/ui/ArchiveLink';
import RecordStamp from '../../components/ui/RecordStamp';
import { useLists, withCurrent } from '../../lib/lists';

const asArray = (d) => (Array.isArray(d) ? d : d?.meetings || []);


export default function SKMeetings() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState('upcoming');
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);
  const [qr, setQr] = useState(null);
  const [manage, setManage] = useState(null);
  const { user } = useAuth();
  const canWriteMinutes = user?.role === ROLES.SECRETARY; // the Chairperson writes them in the Head Console
  const [params, setParams] = useSearchParams();
  const [minutesId, setMinutesId] = useState(() => params.get('minutes')); // ?minutes=<id> from the dashboard

  const { data, isLoading } = useQuery({ queryKey: ['meetings'], queryFn: async () => (await api.get('/meetings')).data });
  const [now] = useState(() => Date.now());
  const refresh = () => qc.invalidateQueries({ queryKey: ['meetings'] });

  const meetings = asArray(data).map((m) => ({ ...m, _past: new Date(m.date).getTime() < now }))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  const upcoming = meetings.filter((m) => !m._past);
  const past = meetings.filter((m) => m._past).reverse();
  const shown = filter === 'past' ? past : upcoming;
  const openNew = () => setForm({ mode: 'create', data: {} });

  const delM = useMutation({
    mutationFn: (id) => api.delete(`/meetings/${id}`),
    onSuccess: () => { toast.success('Event moved to the Archive.'); setDel(null); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });

  const [page, setPage] = useState(1);
  const PAGE = 10;
  const go = (v) => { setFilter(v); setPage(1); };
  const next = upcoming[0];
  const thisMonth = meetings.filter((m) => { const d = new Date(m.date), t = new Date(now); return d.getMonth() === t.getMonth() && d.getFullYear() === t.getFullYear(); }).length;
  const liveQr = meetings.filter((m) => m.qrActive && !m._past).length;
  const minutesDue = past.filter((m) => m.type === 'Meeting' && !m.minutes?.text).length;
  const minutesLabelOf = (m) => (m.minutes?.text ? 'Minutes' : canWriteMinutes ? 'Write minutes' : 'Minutes');

  // One event as a row: the action that fits the day at the side, the other tools in the "⋮" menu
  const row = (m) => {
    const live = m.qrActive && !m._past;
    // minutes are written once the meeting has started
    const canMinutes = !!m.minutes?.text || new Date(m.date).getTime() <= now;
    const main = m._past
      ? (canMinutes ? { label: minutesLabelOf(m), icon: FileText, onClick: () => setMinutesId(m._id) } : null)
      : { label: live ? 'Show QR' : 'QR check-in', icon: QrCode, onClick: () => setQr(m), primary: live };
    return (
      <EventRow key={m._id} m={m} past={m._past} live={live} main={main} tools={[
        { label: m._past ? 'QR check-in' : minutesLabelOf(m), icon: m._past ? QrCode : FileText, onClick: () => (m._past ? setQr(m) : setMinutesId(m._id)), hidden: !m._past && !canMinutes },
        { label: `Attendance${(m.checkedIn || []).length ? ` (${m.checkedIn.length})` : ''}`, icon: Users, onClick: () => setManage({ id: m._id, tab: 'checkins' }) },
        { label: 'Volunteers', icon: HandHeart, onClick: () => setManage({ id: m._id, tab: 'volunteers' }), hidden: !m.needsVolunteers },
        { label: `Feedback${(m.comments || []).length ? ` (${m.comments.length})` : ''}`, icon: MessageSquare, onClick: () => setManage({ id: m._id, tab: 'comments' }) },
        { label: 'Edit', icon: Pencil, onClick: () => setForm({ mode: 'edit', data: m }) },
        // removing moves it to the Archive; nothing is deleted
        { label: 'Move to Archive', icon: ArchiveIcon, onClick: () => setDel(m), danger: true },
      ]} />
    );
  };
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const safePage = Math.min(page, pages);
  const shownRows = shown.slice((safePage - 1) * PAGE, safePage * PAGE);

  return (
    <>
      <PageBand title="Meetings & Events"
        facts={[
          next ? <>Next: <b className="font-semibold text-brand-fg">{next.title}</b>, {whenText(next, now)}</> : 'Nothing scheduled',
          `${thisMonth} ${thisMonth === 1 ? 'event' : 'events'} this month`,
          liveQr ? `Check-in open for ${liveQr}` : null,
          minutesDue ? `${minutesDue} ${minutesDue === 1 ? 'meeting needs' : 'meetings need'} minutes` : null,
        ]}
        actions={<><ArchiveLink tab="meetings" /><OfficialCheckIn /><Button className="bg-gold text-gold-fg hover:brightness-95" onClick={openNew}><Plus className="h-4 w-4" /> New event</Button></>} />

      {isLoading ? <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div> : (
        <div className="space-y-5">
          <ViewTabs value={filter} onChange={go} tabs={[
            { key: 'upcoming', label: 'Upcoming', count: upcoming.length },
            { key: 'past', label: 'Past', count: past.length },
            { key: 'calendar', label: 'Calendar', icon: CalendarDays },
          ]} />

          {filter === 'calendar' ? (
            <EventCalendar events={meetings} renderEvents={(day) => <ul className="space-y-3">{day.map(row)}</ul>} />
          ) : (
            <section aria-labelledby="ev-list" className="space-y-3">
              <SectionBar id="ev-list" title={filter === 'past' ? 'Past events' : 'Upcoming events'} count={shown.length}
                action={{ label: 'View calendar', onClick: () => go('calendar') }} />
              {shown.length === 0 ? (
                <div className="rounded-2xl border border-border/80 bg-surface p-6">
                  <EmptyState icon={CalendarDays} title={filter === 'past' ? 'No past events' : 'Nothing scheduled'}
                    description={filter === 'past' ? 'Finished meetings and events appear here.' : 'Create an event for the kabataan to join.'}
                    action={filter === 'past' ? null : <Button onClick={openNew}><Plus className="h-4 w-4" /> New event</Button>} />
                </div>
              ) : (
                <>
                  <ul className="space-y-3">{shownRows.map(row)}</ul>
                  {shown.length > PAGE && <Pager page={safePage} pages={pages} total={shown.length} size={PAGE} onPage={setPage} noun="events" />}
                </>
              )}
            </section>
          )}

          {filter === 'upcoming' && past.length > 0 && (
            <section aria-labelledby="ev-recent" className="space-y-3 pt-2">
              <SectionBar id="ev-recent" title="Recent events" action={{ label: 'View all', onClick: () => go('past') }} />
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-card">
                {past.slice(0, 3).map((m) => (
                  <RecentRow key={m._id} m={m} note={<MinutesNote m={m} />} action={{ label: minutesLabelOf(m), icon: FileText, onClick: () => setMinutesId(m._id) }} />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {form && <MeetingForm modal={form} onClose={() => setForm(null)} onDone={() => { setForm(null); refresh(); }} />}
      {qr && <QRModal meeting={qr} onClose={() => setQr(null)} onChange={refresh} />}
      {minutesId && meetings.find((x) => x._id === minutesId) && (
        <MinutesModal meeting={meetings.find((x) => x._id === minutesId)} canEdit={canWriteMinutes} onSaved={refresh}
          onClose={() => { setMinutesId(null); if (params.get('minutes')) setParams({}, { replace: true }); }} />
      )}
      {manage && <ManageModal id={manage.id} initialTab={manage.tab} onClose={() => setManage(null)} />}

      <Modal open={!!del} onClose={() => setDel(null)} title="Remove this event?"
        footer={<><Button variant="ghost" onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" loading={delM.isPending} onClick={() => delM.mutate(del._id)}>Move to Archive</Button></>}>
        <p className="text-sm text-muted">“{del?.title}” moves to the Archive. Members who said they’re going are told it’s cancelled; check-ins and points stay. You can restore it from the Archive.</p>
      </Modal>
    </>
  );
}

function MeetingForm({ modal, onClose, onDone }) {
  const lists = useLists(); // the SK's lists (Maintenance)
  const isEdit = modal.mode === 'edit';
  const d = modal.data;
  const [form, setForm] = useState({
    title: d.title || '', type: d.type || 'Meeting',
    date: d.date ? localDateInput(d.date) : '', time: timeTextOf(timeInputOf(d.time)),
    venue: d.venue || '', municipality: d.municipality || 'Santa Cruz',
    agenda: d.agenda || '', description: d.description || '',
    criterion: d.criterion || 'sk_program',
    needsVolunteers: !!d.needsVolunteers, volunteerRole: d.volunteerRole || '', volunteerSlots: d.volunteerSlots ?? 0,
    sitios: d.sitios || [], openToSex: d.openToSex || 'all', endTime: d.endTime || '',
  });
  const on = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  const m = useMutation({
    mutationFn: (p) => (isEdit ? api.put(`/meetings/${d._id}`, p) : api.post('/meetings', p)),
    onSuccess: () => { toast.success(isEdit ? 'Updated.' : 'Event created.'); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const submit = (e) => {
    e.preventDefault();
    if (!form.title || !form.date) return toast.error('Title and date are required.');
    m.mutate({
      ...form, time: form.time, date: combineDateTime(form.date, form.time),
      volunteerSlots: Number(form.volunteerSlots) || 0,
    });
  };
  return (
    <Modal open onClose={onClose} title={isEdit ? 'Edit event' : 'New event'} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>{isEdit ? 'Save' : 'Create'}</Button></>}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Title" name="title" value={form.title} onChange={on} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Type" name="type" value={form.type} onChange={on}>{withCurrent(lists.eventTypes, form.type).map((t) => <option key={t}>{t}</option>)}</Select>
          <CriterionSelect value={form.criterion} onChange={on} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Date" name="date" type="date" value={form.date} onChange={on}
            min={isEdit && d.date && localDateInput(d.date) < localDateInput() ? localDateInput(d.date) : localDateInput()} />
          <TimeSelect value={form.time} onChange={(t) => setForm((f) => ({ ...f, time: t, endTime: t ? f.endTime : '' }))} />
          <div className="sm:col-start-2"><TimeSelect label="Ends at" disabled={!form.time} hint={form.time ? 'Optional.' : 'Choose the start time first.'} value={form.endTime || ''} onChange={(t) => setForm((f) => ({ ...f, endTime: t }))} /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Venue" name="venue" value={form.venue} onChange={on} placeholder="e.g. SK Session Hall" />
          <Input label="Municipality" name="municipality" value={form.municipality} onChange={on} />
        </div>
        <Textarea label="Agenda" name="agenda" value={form.agenda} onChange={on} rows={2} />
        <Textarea label="Description" name="description" value={form.description} onChange={on} rows={2} />

        {/* Volunteer sign-up */}
        <MoreOptions title="Limit who can join" summary={audienceText(form) || 'Optional: particular sitios, or male or female members only'} defaultOpen={!!audienceText(form)}>
          <AudiencePicker sitios={form.sitios} openToSex={form.openToSex} onChange={(a) => setForm((f) => ({ ...f, ...a }))} />
        </MoreOptions>
        <div className="space-y-3 rounded-xl border border-border p-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-fg">
            <input type="checkbox" checked={form.needsVolunteers}
              onChange={(e) => setForm((f) => ({ ...f, needsVolunteers: e.target.checked }))}
              className="h-4 w-4 rounded border-border text-primary focus:ring-primary" />
            <HandHeart className="h-4 w-4 text-accent" /> This event needs volunteers
          </label>
          {form.needsVolunteers && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Volunteer role / task" name="volunteerRole" value={form.volunteerRole} onChange={on} placeholder="e.g. Registration & crowd control" />
              <Input label="Slots (0 = unlimited)" name="volunteerSlots" type="number" value={form.volunteerSlots} onChange={on} />
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}

function QRModal({ meeting, onClose, onChange }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['meeting', meeting._id], queryFn: async () => (await api.get(`/meetings/${meeting._id}`)).data.meeting });
  const [duration, setDuration] = useState(120);
  const m = data || meeting;
  const live = m.qrActive;

  const refresh = () => { qc.invalidateQueries({ queryKey: ['meeting', meeting._id] }); onChange?.(); };
  const genM = useMutation({
    mutationFn: () => api.post(`/meetings/${meeting._id}/generate-qr`, { durationMinutes: Number(duration) }),
    onSuccess: () => { toast.success('QR check-in activated.'); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const offM = useMutation({
    mutationFn: () => api.put(`/meetings/${meeting._id}/deactivate-qr`),
    onSuccess: () => { toast.success('QR deactivated. Event ended.'); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });

  return (
    <Modal open onClose={onClose} title="QR check-in" size="md" footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      {isLoading ? <div className="flex justify-center py-8"><Spinner className="h-6 w-6 text-primary" /></div>
        : (
          <div className="space-y-4 text-center">
            <p className="text-sm font-bold text-fg">{m.title}</p>
            {live && m.qrToken ? (
              <>
                {/* drawn locally — the token is a secret and must not go to an outside QR service */}
                <div className="mx-auto w-fit rounded-xl border border-border bg-white p-3" role="img" aria-label="Check-in QR code"><QRCodeCanvas value={m.qrToken || ''} size={220} /></div>
                <p className="text-xs text-muted">Kabataan scan this to check in and earn points.{m.qrExpiry ? ` Expires ${new Date(m.qrExpiry).toLocaleString('en-PH')}.` : ''}</p>
                <Button variant="danger" loading={offM.isPending} onClick={() => offM.mutate()} className="w-full"><Power className="h-4 w-4" /> Deactivate &amp; end</Button>
              </>
            ) : (
              qrDay(meeting).when !== 'today' ? (
                <p role="status" className="rounded-xl border border-border bg-surface2/60 px-3 py-2.5 text-sm text-fg">{qrDay(meeting).text}</p>
              ) : <>
                <p className="text-sm text-muted">Activate the QR to let kabataan check in. It switches off by midnight tonight at the latest.</p>
                <div className="flex items-center justify-center gap-2">
                  <span className="text-sm text-muted">Open for</span>
                  <Select value={duration} onChange={(e) => setDuration(e.target.value)} className="w-auto">
                    {[60, 120, 180, 240].map((d) => <option key={d} value={d}>{d} min</option>)}
                  </Select>
                </div>
                <Button loading={genM.isPending} onClick={() => genM.mutate()} className="w-full"><QrCode className="h-4 w-4" /> Activate QR check-in</Button>
              </>
            )}
          </div>
        )}
    </Modal>
  );
}

function ManageModal({ id, initialTab, onClose }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState(initialTab || 'checkins');
  const { data, isLoading } = useQuery({ queryKey: ['meeting', id], queryFn: async () => (await api.get(`/meetings/${id}`)).data.meeting });
  const m = data || {};
  const checkedIn = m.checkedIn || [];
  const comments = m.comments || [];
  const volunteers = m.volunteers || [];

  const delC = useMutation({
    mutationFn: (cid) => api.delete(`/meetings/${id}/comments/${cid}`),
    onSuccess: () => { toast.success('Comment removed.'); qc.invalidateQueries({ queryKey: ['meeting', id] }); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });

  const tabs = [
    { k: 'checkins', label: `Attendance (${checkedIn.length})` },
    ...(m.needsVolunteers ? [{ k: 'volunteers', label: `Volunteers (${volunteers.length})` }] : []),
    { k: 'comments', label: `Feedback (${comments.length})` },
  ];

  return (
    <Modal open onClose={onClose} title={m.title || 'Event'} size="lg" footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      <RecordStamp record={m} className="mb-3" />
      <div className="mb-4 inline-flex flex-wrap rounded-xl border border-border bg-surface p-1">
        {tabs.map((t) => (
          <button key={t.k} onClick={() => setTab(t.k)}
            className={cn('rounded-lg px-3 py-1.5 text-sm font-semibold transition', tab === t.k ? 'bg-primary text-primary-fg' : 'text-muted hover:text-fg')}>
            {t.label}
          </button>
        ))}
      </div>

      {isLoading ? <div className="flex justify-center py-8"><Spinner className="h-6 w-6 text-primary" /></div>
        : tab === 'checkins' ? (
          <AttendancePanel meetingId={id} audience={m} />
        ) : tab === 'volunteers' ? (
          <>
            {m.volunteerRole && <p className="mb-3 text-sm text-muted">Task: <span className="font-medium text-fg">{m.volunteerRole}</span>{m.volunteerSlots ? ` · ${volunteers.length}/${m.volunteerSlots} slots` : ''}</p>}
            {volunteers.length === 0 ? <EmptyState icon={HandHeart} title="No volunteers yet" description="Kabataan who sign up to help will appear here." />
              : (
                <div className="max-h-[55vh] space-y-2 overflow-y-auto">
                  {volunteers.map((v, i) => (
                    <div key={v._id || i} className="flex items-center gap-3 rounded-xl bg-surface2/60 px-3 py-2.5">
                      <Avatar name={`${v.user?.firstName || ''} ${v.user?.lastName || ''}`} src={v.user?.photo} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-fg">{v.user?.firstName} {v.user?.lastName}</p>
                        <p className="truncate text-xs text-subtle">{[v.user?.purok, v.user?.contactNumber].filter(Boolean).join(' · ') || '—'}</p>
                        {v.note && <p className="mt-0.5 text-xs italic text-muted">“{v.note}”</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
          </>
        ) : (
          comments.length === 0 ? <EmptyState icon={MessageSquare} title="No feedback yet" description="Feedback from kabataan appears here once the event starts." />
            : (
              <div className="max-h-[55vh] space-y-2 overflow-y-auto">
                {comments.map((c) => (
                  <div key={c._id} className="rounded-xl bg-surface2/60 px-3 py-2.5">
                    <div className="flex items-start gap-3">
                      <Avatar name={`${c.user?.firstName || ''} ${c.user?.lastName || ''}`} src={c.user?.photo} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-fg">{c.user?.firstName} {c.user?.lastName} {c.user?.role && c.user.role !== 'kabataan' && <span className="text-xs font-normal text-primary">· SK</span>}</p>
                        <p className="text-sm text-muted">{c.text}</p>
                        <p className="mt-0.5 text-xs text-subtle">{c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : ''}</p>
                      </div>
                      <button onClick={() => delC.mutate(c._id)} className="text-danger hover:opacity-70" title="Remove"><X className="h-4 w-4" /></button>
                    </div>
                  </div>
                ))}
              </div>
            )
        )}
    </Modal>
  );
}