import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useSearchParams } from 'react-router-dom';
import { QrCode, Megaphone, Check, MapPin, Star, CalendarDays, CalendarCheck, MessageSquareText, HandHeart, Clock, Users, HelpCircle, XCircle } from 'lucide-react';
import CheckInCelebration from '../../components/gamify/CheckInCelebration';
import api from '../../lib/api';
import { Card, CardContent, Spinner, Badge, Button, Modal, PageHeader, EmptyState } from '../../components/ui';
import DateTile from '../../components/events/DateTile';
import EventCalendar from '../../components/events/EventCalendar';
import { EventRow, RecentRow, SectionBar, ViewTabs } from '../../components/events/EventRow';
import PageBand from '../../components/ui/PageBand';
import { Pager } from '../../components/programs/ProgramList';
import { useAuth } from '../../context/auth-store';
import { isPastEvent, whenText } from '../../lib/events';
import FeedbackModal from '../../components/events/FeedbackModal';
import AnnouncementFeed from '../../components/announcements/AnnouncementFeed';
import QRScanner from '../../components/events/QRScanner';

// Going / Maybe / Can't go (the ISO evaluators asked for "not going" and "not available")
const RSVP_CHOICES = [
    { key: 'going', label: "I'm going", icon: CalendarCheck },
    { key: 'maybe', label: 'Maybe', icon: HelpCircle },
    { key: 'notgoing', label: "Can't go", icon: XCircle },
];

export default function KabEvents() {
    const { user } = useAuth();
    const qc = useQueryClient();
    // ?scan=1 (from the Home "Scan to check in" tile) opens the camera right away
    const [params] = useSearchParams();
    const [scan, setScan] = useState(() => params.get('scan') === '1');
    const [filter, setFilter] = useState('upcoming');
    const [feedbackFor, setFeedbackFor] = useState(null); // event whose feedback is open

    const { data: meetings = [], isLoading } = useQuery({
        queryKey: ['sk-meetings-all'],
        queryFn: async () => {
            const list = (await api.get('/meetings')).data.meetings || [];
            const now = Date.now();
            return list.map((m) => ({ ...m, _past: isPastEvent(m, now), _started: new Date(m.date).getTime() <= now }))
                .sort((a, b) => new Date(a.date) - new Date(b.date));
        },
    });

    const rsvpM = useMutation({
        mutationFn: ({ id, status }) => api.put(`/meetings/${id}/rsvp`, { status }),
        onSuccess: (r) => { toast.success(r.data.message || 'Updated.'); qc.invalidateQueries({ queryKey: ['sk-meetings-all'] }); },
        onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
    });
    const volunteerM = useMutation({
        mutationFn: (id) => api.put(`/meetings/${id}/volunteer`),
        onSuccess: (r) => { toast.success(r.data.message || 'Updated.'); qc.invalidateQueries({ queryKey: ['sk-meetings-all'] }); },
        onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
    });
    const [celebrate, setCelebrate] = useState(null); // the feedback screen after a check-in
    const checkinM = useMutation({
        // Note the achievements before, check in, then read them again to show what was unlocked
        mutationFn: async (qrToken) => {
            const before = qc.getQueryData(['gamification']) || await api.get('/gamification/me').then((x) => x.data).catch(() => null);
            const r = await api.post('/meetings/checkin', { qrToken });
            const [after, points] = await Promise.all([
                api.get('/gamification/me').then((x) => x.data).catch(() => null),
                api.get('/points/my').then((x) => x.data).catch(() => null),
            ]);
            return { r, before, after, points };
        },
        onSuccess: ({ r, before, after, points }) => {
            setCelebrate({ result: r.data, before, after, points });
            setScan(false);
            qc.invalidateQueries({ queryKey: ['gamification'] });
            qc.invalidateQueries({ queryKey: ['sk-meetings-all'] });
            qc.invalidateQueries({ queryKey: ['my-points'] });
            qc.invalidateQueries({ queryKey: ['points-history'] });
        },
        onError: (e) => { toast.error(e.response?.data?.message || 'Check-in failed.'); setScan(false); },
    });

    const mine = (arr) => (arr || []).some((x) => (x.user?._id || x.user) === user?._id);
    const upcoming = meetings.filter((m) => !m._past);
    const past = meetings.filter((m) => m._past).reverse();
    const shown = filter === 'past' ? past : upcoming;

    const [now] = useState(() => Date.now());
    const [page, setPage] = useState(1);
    const PAGE = 10;
    const go = (v) => { setFilter(v); setPage(1); };
    const answerOf = (m) => (m.rsvp || []).find((x) => (x.user?._id || x.user) === user?._id)?.status || null;
    const next = upcoming[0];
    const goingTo = upcoming.filter((m) => answerOf(m) === 'going').length;
    const attended = meetings.filter((m) => mine(m.checkedIn)).length;

    // One event: the same row the officers see; under it, the member's own choices
    const row = (m) => {
        const answer = answerOf(m);
        const checkedIn = mine(m.checkedIn);
        const vols = m.volunteers || [];
        const volunteering = mine(vols);
        const slots = m.volunteerSlots || 0;
        const full = slots > 0 && vols.length >= slots && !volunteering;
        const chips = <>
            {checkedIn && <Badge variant="success"><Check className="h-3 w-3" /> Checked in</Badge>}
            {!checkedIn && answer === 'going' && !m._past && <Badge variant="primary"><CalendarCheck className="h-3 w-3" /> Going</Badge>}
        </>;
        const volunteerBox = !m._past && m.needsVolunteers;
        const footer = (volunteerBox || m._started || !checkedIn) && (
            <div className="space-y-3">
                {volunteerBox && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface2/50 p-3">
                        <div className="min-w-0">
                            <p className="flex items-center gap-1 text-xs font-bold text-primary"><HandHeart aria-hidden="true" className="h-3.5 w-3.5" /> Volunteers needed</p>
                            {m.volunteerRole && <p className="truncate text-xs text-fg">{m.volunteerRole}</p>}
                            <p className="flex items-center gap-1 text-xs text-muted"><Users aria-hidden="true" className="h-3 w-3" />{vols.length}{slots > 0 ? ` of ${slots}` : ''} signed up</p>
                        </div>
                        <Button size="sm" className="h-11 sm:h-9" variant={volunteering ? 'ghost' : 'outline'} loading={volunteerM.isPending} disabled={full}
                            onClick={() => volunteerM.mutate(m._id)}>
                            {volunteering ? <><Check className="h-4 w-4" /> Volunteering</> : full ? 'Slots full' : <><HandHeart className="h-4 w-4" /> Volunteer</>}
                        </Button>
                    </div>
                )}
                {m._started ? (
                    <div className="flex flex-wrap items-center gap-2">
                        {m._past && !checkedIn && <span className="text-xs font-medium text-subtle">This event has ended</span>}
                        <Button size="sm" className="h-11 sm:h-9" variant="outline" onClick={() => setFeedbackFor(m)}>
                            <MessageSquareText className="h-4 w-4" /> Give feedback{(m.comments || []).length ? ` · ${m.comments.length}` : ''}
                        </Button>
                    </div>
                ) : !checkedIn && (
                    <div role="group" aria-label="Will you attend?" className="grid grid-cols-3 items-center gap-1.5 sm:flex sm:flex-wrap">
                        <span className="col-span-3 mr-1 text-xs font-medium text-muted sm:col-span-1">Will you attend?</span>
                        {RSVP_CHOICES.map((c) => (
                            <Button key={c.key} size="sm" className="h-11 px-2 sm:h-9 sm:px-3" variant={answer === c.key ? 'primary' : 'outline'} aria-pressed={answer === c.key}
                                disabled={rsvpM.isPending} onClick={() => rsvpM.mutate({ id: m._id, status: c.key })}>
                                {answer === c.key ? <Check className="hidden h-4 w-4 sm:block" /> : <c.icon className="hidden h-4 w-4 sm:block" />}<span className="whitespace-nowrap">{c.label}</span>
                            </Button>
                        ))}
                    </div>
                )}
            </div>
        );
        return <EventRow key={m._id} m={m} past={m._past} chips={chips} footer={footer} />;
    };
    const pages = Math.max(1, Math.ceil(shown.length / PAGE));
    const safePage = Math.min(page, pages);

    return (
        <div className="space-y-5">
            <PageBand title="Events" className="mb-0"
                facts={[
                    next ? <>Next: <b className="font-semibold text-brand-fg">{next.title}</b>, {whenText(next, now)}</> : 'Nothing scheduled yet',
                    goingTo ? `You're going to ${goingTo}` : null,
                    attended ? `You've checked in to ${attended}` : null,
                ]}
                actions={<Button className="bg-gold text-gold-fg hover:brightness-95" onClick={() => setScan(true)}><QrCode className="h-4 w-4" /> Scan to check in</Button>} />

            <ViewTabs value={filter} onChange={go} tabs={[
                { key: 'upcoming', label: 'Upcoming', count: upcoming.length },
                { key: 'past', label: 'Past', count: past.length },
                { key: 'calendar', label: 'Calendar', icon: CalendarDays },
                { key: 'news', label: 'Announcements', short: 'News', icon: Megaphone },
            ]} />

            {isLoading ? (
                <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>
            ) : filter === 'news' ? (
                <AnnouncementFeed full />
            ) : filter === 'calendar' ? (
                <EventCalendar events={meetings} renderEvents={(day) => <ul className="space-y-3">{day.map(row)}</ul>} />
            ) : (
                <>
                    <section aria-labelledby="ev-list" className="space-y-3">
                        <SectionBar id="ev-list" title={filter === 'past' ? 'Past events' : 'Upcoming events'} count={shown.length}
                            action={{ label: 'View calendar', onClick: () => go('calendar') }} />
                        {shown.length === 0 ? (
                            <div className="rounded-2xl border border-border/80 bg-surface p-6">
                                <EmptyState icon={CalendarDays} title={filter === 'past' ? 'No past events yet' : 'Nothing scheduled yet'}
                                    description={filter === 'upcoming' ? 'New events from the SK will appear here. Check back soon.' : 'Events you attended will show up here.'} />
                            </div>
                        ) : (
                            <>
                                <ul className="space-y-3">{shown.slice((safePage - 1) * PAGE, safePage * PAGE).map(row)}</ul>
                                {shown.length > PAGE && <Pager page={safePage} pages={pages} total={shown.length} size={PAGE} onPage={setPage} noun="events" />}
                            </>
                        )}
                    </section>

                    {filter === 'upcoming' && past.length > 0 && (
                        <section aria-labelledby="ev-recent" className="space-y-3 pt-2">
                            <SectionBar id="ev-recent" title="Recent events" action={{ label: 'View all', onClick: () => go('past') }} />
                            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-card">
                                {past.slice(0, 3).map((m) => (
                                    <RecentRow key={m._id} m={m}
                                        note={mine(m.checkedIn) ? <span className="text-success">You checked in</span> : null}
                                        action={{ label: 'Give feedback', icon: MessageSquareText, onClick: () => setFeedbackFor(m) }} />
                                ))}
                            </ul>
                        </section>
                    )}
                </>
            )}

            <Modal open={scan} onClose={() => setScan(false)} title="Scan check-in QR" size="md"
                footer={<Button variant="ghost" onClick={() => setScan(false)}>Cancel</Button>}>
                <div className="space-y-3">
                    <p className="text-center text-sm text-muted">Point your camera at the QR shown by your SK Officer.</p>
                    {scan && <QRScanner onDecode={(token) => checkinM.mutate(token)} />}
                    {checkinM.isPending && <div className="flex justify-center"><Spinner className="h-6 w-6 text-primary" /></div>}
                </div>
            </Modal>

            <FeedbackModal
                meetingId={feedbackFor?._id}
                meetingTitle={feedbackFor?.title}
                startsAt={feedbackFor?.date}
                open={!!feedbackFor}
                onClose={() => { setFeedbackFor(null); qc.invalidateQueries({ queryKey: ['sk-meetings-all'] }); }}
            />
        <CheckInCelebration data={celebrate} onClose={() => setCelebrate(null)} />
        </div>
    );
}