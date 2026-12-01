import TimeSelect from '../../components/events/TimeSelect';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { QRCodeCanvas } from 'qrcode.react';
import toast from 'react-hot-toast';
import { Archive as ArchiveIcon, Plus, Pencil, Trash2, QrCode, Users, Calendar, Power, HandHeart, MapPin, Clock, Star, CalendarClock, CheckCircle2, Radio, FileText, MessageSquare } from 'lucide-react';
import MinutesModal from '../../components/events/MinutesModal';
import AttendancePanel from '../../components/events/AttendancePanel';
import OfficialCheckIn from '../../components/events/OfficialCheckIn';
import FeedbackModal from '../../components/events/FeedbackModal';
import AudiencePicker from '../../components/events/AudiencePicker';
import { audienceText } from '../../lib/audience';
import MoreOptions from '../../components/ui/MoreOptions';
import api from '../../lib/api';
import CriterionSelect from '../../components/points/CriterionSelect';
import {
  PageHeader, Card, CardContent, Spinner, Badge, Button, Input, Textarea, Select,
  Modal, EmptyState, Avatar, IconButton, StatCard,
} from '../../components/ui';
import { localDateInput } from '../../lib/utils';
import { combineDateTime, timeInputOf, timeTextOf, qrDay, whenText } from '../../lib/events';
import DateTile from '../../components/events/DateTile';
import EventCalendar from '../../components/events/EventCalendar';
import { EventRow, RecentRow, MinutesNote, SectionBar, ViewTabs } from '../../components/events/EventRow';
import PageBand from '../../components/ui/PageBand';
import { Pager } from '../../components/programs/ProgramList';
import ArchiveLink from '../../components/ui/ArchiveLink';
import RecordStamp from '../../components/ui/RecordStamp';
import { useLists, withCurrent } from '../../lib/lists';

const fmtTime = (d) => new Date(d).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });

export default function Meetings() {
  const qc = useQueryClient();
  const [modal, setModal] = useState(null);
  const [qr, setQr] = useState(null);
  const [del, setDel] = useState(null);
  const [vol, setVol] = useState(null);
  const [attend, setAttend] = useState(null); // meeting whose attendance is open
  const [feedbackFor, setFeedbackFor] = useState(null);
  const [params, setParams] = useSearchParams();
  const [minutesId, setMinutesId] = useState(() => params.get('minutes'));

  const { data: meetings = [], isLoading } = useQuery({
    queryKey: ['meetings'],
    queryFn: async () => (await api.get('/meetings')).data.meetings,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['meetings'] });
  const delM = useMutation({ mutationFn: (id) => api.delete(`/meetings/${id}`), onSuccess: () => { toast.success('Event moved to the Archive.'); setDel(null); refresh(); }, onError: (e) => toast.error(e.response?.data?.message || 'Failed.') });

  const [now] = useState(() => Date.now()); // fixed for this visit, so lists don't shuffle while open
  const sorted = useMemo(() => {
    const up = meetings.filter((m) => new Date(m.date).getTime() >= now - 3 * 3600e3).sort((x, y) => new Date(x.date) - new Date(y.date));
    const past = meetings.filter((m) => new Date(m.date).getTime() < now - 3 * 3600e3).sort((x, y) => new Date(y.date) - new Date(x.date));
    return { upcoming: up, past };
  }, [meetings, now]);
  const [view, setView] = useState('upcoming');
  const thisMonth = meetings.filter((m) => { const d = new Date(m.date), t = new Date(now); return d.getMonth() === t.getMonth() && d.getFullYear() === t.getFullYear(); }).length;
  const liveQr = meetings.filter((m) => m.qrActive).length;
  const openNew = () => setModal({ mode: 'create', data: {} });

  const [page, setPage] = useState(1);
  const PAGE = 10;
  const next = sorted.upcoming[0];
  const minutesDue = sorted.past.filter((m) => m.type === 'Meeting' && !m.minutes?.text).length;
  const go = (v) => { setView(v); setPage(1); };

  // One event as a row: the action that fits the day at the side, the other tools in the "⋮" menu
  const row = (m) => {
    const past = new Date(m.date).getTime() < now - 3 * 3600e3;
    const canMinutes = m.minutes?.text || new Date(m.date).getTime() <= now + 864e5;
    const minutesLabel = m.minutes?.text ? 'Minutes' : 'Write minutes';
    const main = past
      ? { label: minutesLabel, icon: FileText, onClick: () => setMinutesId(m._id) }
      : { label: m.qrActive ? 'Show QR' : 'QR check-in', icon: QrCode, onClick: () => setQr(m), primary: m.qrActive };
    return (
      <EventRow key={m._id} m={m} past={past} live={m.qrActive} main={main} tools={[
        { label: past ? 'QR check-in' : minutesLabel, icon: past ? QrCode : FileText, onClick: () => (past ? setQr(m) : setMinutesId(m._id)), hidden: !past && !canMinutes },
        { label: `Attendance${(m.checkedIn || []).length ? ` (${m.checkedIn.length})` : ''}`, icon: Users, onClick: () => setAttend(m) },
        { label: `Feedback${(m.comments || []).length ? ` (${m.comments.length})` : ''}`, icon: MessageSquare, onClick: () => setFeedbackFor(m) },
        { label: 'Volunteers', icon: HandHeart, onClick: () => setVol(m), hidden: !m.needsVolunteers },
        { label: 'Edit', icon: Pencil, onClick: () => setModal({ mode: 'edit', data: m }) },
        // removing moves it to the Archive; nothing is deleted
        { label: 'Move to Archive', icon: ArchiveIcon, onClick: () => setDel(m), danger: true },
      ]} />
    );
  };
  const listOf = view === 'past' ? sorted.past : sorted.upcoming;
  const pages = Math.max(1, Math.ceil(listOf.length / PAGE));
  const safePage = Math.min(page, pages);
  const shownRows = listOf.slice((safePage - 1) * PAGE, safePage * PAGE);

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

      {isLoading ? <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>
        : meetings.length === 0 ? <EmptyState icon={Calendar} title="No meetings or events yet" description="Schedule a council meeting or a youth activity to get started." action={<Button onClick={openNew}><Plus className="h-4 w-4" /> New event</Button>} />
        : (
          <div className="space-y-5">
            <ViewTabs value={view} onChange={go} tabs={[
              { key: 'upcoming', label: 'Upcoming', count: sorted.upcoming.length },
              { key: 'past', label: 'Past', count: sorted.past.length },
              { key: 'calendar', label: 'Calendar', icon: Calendar },
            ]} />

            {view === 'calendar' ? (
              <EventCalendar events={meetings} renderEvents={(day) => <ul className="space-y-3">{day.map(row)}</ul>} />
            ) : (
              <section aria-labelledby="ev-list" className="space-y-3">
                <SectionBar id="ev-list" title={view === 'past' ? 'Past events' : 'Upcoming events'} count={listOf.length}
                  action={{ label: 'View calendar', onClick: () => go('calendar') }} />
                {listOf.length === 0 ? (
                  <div className="rounded-2xl border border-border/80 bg-surface p-6">
                    <EmptyState icon={CalendarClock} title={view === 'upcoming' ? 'Nothing scheduled' : 'No past events'}
                      description={view === 'upcoming' ? 'Schedule the next meeting or youth activity.' : 'Finished meetings and events appear here.'}
                      action={view === 'upcoming' && <Button onClick={openNew}><Plus className="h-4 w-4" /> New event</Button>} />
                  </div>
                ) : (
                  <>
                    <ul className="space-y-3">{shownRows.map(row)}</ul>
                    {listOf.length > PAGE && <Pager page={safePage} pages={pages} total={listOf.length} size={PAGE} onPage={setPage} noun="events" />}
                  </>
                )}
              </section>
            )}

            {view === 'upcoming' && sorted.past.length > 0 && (
              <section aria-labelledby="ev-recent" className="space-y-3 pt-2">
                <SectionBar id="ev-recent" title="Recent events" action={{ label: 'View all', onClick: () => go('past') }} />
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-card">
                  {sorted.past.slice(0, 3).map((m) => (
                    <RecentRow key={m._id} m={m} note={<MinutesNote m={m} />} action={{ label: m.minutes?.text ? 'Minutes' : 'Write minutes', icon: FileText, onClick: () => setMinutesId(m._id) }} />
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

      {modal && <MeetingForm modal={modal} onClose={() => setModal(null)} onDone={() => { setModal(null); refresh(); }} />}
      {qr && <QRModal meeting={qr} onClose={() => { setQr(null); refresh(); }} />}
      {minutesId && meetings.find((x) => x._id === minutesId) && (
        <MinutesModal meeting={meetings.find((x) => x._id === minutesId)} canEdit onSaved={refresh}
          onClose={() => { setMinutesId(null); if (params.get('minutes')) setParams({}, { replace: true }); }} />
      )}
      {vol && <VolunteersModal meeting={vol} onClose={() => setVol(null)} />}
      <FeedbackModal officer meetingId={feedbackFor?._id} meetingTitle={feedbackFor?.title} open={!!feedbackFor}
        onClose={() => { setFeedbackFor(null); refresh(); }} />
      {attend && (
        <Modal open onClose={() => setAttend(null)} size="lg" title={`Attendance · ${attend.title}`}
          description={new Date(attend.date).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          footer={<Button variant="ghost" onClick={() => setAttend(null)}>Close</Button>}>
          <RecordStamp record={attend} className="mb-3" />
          <AttendancePanel meetingId={attend._id} audience={attend} />
        </Modal>
      )}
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
    date: d.date ? localDateInput(d.date) : '',
    time: d.date ? (d.time ? timeTextOf(timeInputOf(d.time)) : fmtTime(d.date)) : '',
    venue: d.venue || d.location || '', description: d.description || '', criterion: d.criterion || 'sk_program',
    needsVolunteers: !!d.needsVolunteers, volunteerRole: d.volunteerRole || '', volunteerSlots: d.volunteerSlots ?? 0,
    sitios: d.sitios || [], openToSex: d.openToSex || 'all', endTime: d.endTime || '',
  });
  const on = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  const m = useMutation({
    mutationFn: (p) => (isEdit ? api.put(`/meetings/${d._id}`, p) : api.post('/meetings', p)),
    onSuccess: () => { toast.success(isEdit ? 'Updated.' : 'Created.'); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const submit = (e) => {
    e.preventDefault();
    if (!form.title || !form.date) return toast.error('Title and date are required.');
    // send a real timestamp — the server runs in UTC and would misread a bare "2026-10-15T14:00"
    // the time shown on the event follows the picked date & time (an older typed time is replaced)
    m.mutate({ ...form, date: combineDateTime(form.date, form.time), time: form.time, volunteerSlots: Number(form.volunteerSlots) || 0 });
  };
  return (
    <Modal open onClose={onClose} title={isEdit ? 'Edit meeting or event' : 'New meeting or event'} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={m.isPending} onClick={submit}>Save</Button></>}>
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
        <Input label="Venue" name="venue" value={form.venue} onChange={on} placeholder="e.g. Barangay Hall" />
        <Textarea label="Description" name="description" value={form.description} onChange={on} rows={3} />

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

function VolunteersModal({ meeting, onClose }) {
  const { data, isLoading } = useQuery({
    queryKey: ['volunteers', meeting._id],
    queryFn: async () => (await api.get(`/meetings/${meeting._id}/volunteers`)).data,
  });
  const list = data?.volunteers || [];
  return (
    <Modal open onClose={onClose} title={`Volunteers: ${meeting.title}`} size="md" footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      {meeting.volunteerRole && <p className="mb-3 text-sm text-muted">Task: <span className="font-medium text-fg">{meeting.volunteerRole}</span></p>}
      {isLoading ? <div className="flex justify-center py-8"><Spinner className="h-6 w-6 text-primary" /></div>
        : list.length === 0 ? <EmptyState icon={HandHeart} title="No volunteers yet" description="Kabataan who sign up to help will appear here." />
        : (
          <div className="max-h-[55vh] space-y-2 overflow-y-auto">
            {list.map((v, i) => (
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
    </Modal>
  );
}

function QRModal({ meeting, onClose }) {
  const qc = useQueryClient();
  const [minutes, setMinutes] = useState(120);
  const [token, setToken] = useState(meeting.qrActive ? meeting.qrToken : null);

  const checkins = useQuery({ queryKey: ['checkins', meeting._id], queryFn: async () => (await api.get(`/meetings/${meeting._id}/checkins`)).data });

  const genM = useMutation({
    mutationFn: () => api.post(`/meetings/${meeting._id}/generate-qr`, { durationMinutes: Number(minutes) }),
    onSuccess: (r) => { setToken(r.data.qrToken); toast.success('QR activated.'); qc.invalidateQueries({ queryKey: ['meetings'] }); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const offM = useMutation({
    mutationFn: () => api.put(`/meetings/${meeting._id}/deactivate-qr`),
    onSuccess: () => { setToken(null); toast.success('QR deactivated. Event ended.'); qc.invalidateQueries({ queryKey: ['meetings'] }); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });

  return (
    <Modal open onClose={onClose} title={`QR check-in: ${meeting.title}`} size="md"
      footer={<Button variant="ghost" onClick={onClose}>Close</Button>}>
      <div className="flex flex-col items-center gap-4">
        {token ? (
          <>
            <div className="rounded-2xl bg-white p-4"><QRCodeCanvas value={token} size={220} /></div>
            <p className="text-sm text-muted">Kabataan scan this to check in and earn points.</p>
            <Button variant="danger" loading={offM.isPending} onClick={() => offM.mutate()}><Power className="h-4 w-4" /> End event & deactivate</Button>
          </>
        ) : (
          <>
            <QrCode className="h-16 w-16 text-subtle" />
            {qrDay(meeting).when !== 'today' ? (
              <p role="status" className="rounded-xl border border-border bg-surface2/60 px-3 py-2.5 text-center text-sm text-fg">{qrDay(meeting).text}</p>
            ) : (
              <>
                <div className="w-full">
                  <Input label="Active for (minutes)" type="number" value={minutes} onChange={(e) => setMinutes(e.target.value)} hint="It switches off by midnight tonight at the latest." />
                </div>
                <Button loading={genM.isPending} onClick={() => genM.mutate()} className="w-full"><QrCode className="h-4 w-4" /> Generate QR</Button>
              </>
            )}
          </>
        )}
        <div className="mt-2 flex items-center gap-2 text-sm text-muted">
          <Users className="h-4 w-4" /> {checkins.data?.total ?? 0} checked in
        </div>
      </div>
    </Modal>
  );
}