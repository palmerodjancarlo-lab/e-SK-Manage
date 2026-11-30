import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useSearchParams } from 'react-router-dom';
import { QrCode, Megaphone, Check, MapPin, Star, CalendarDays, CalendarCheck, MessageSquareText, HandHeart, Clock, Users, HelpCircle, XCircle } from 'lucide-react';
import CheckInCelebration from '../../components/gamify/CheckInCelebration';
import api from '../../lib/api';
import { Card, CardContent, Spinner, Badge, Button, Modal, PageHeader, EmptyState } from '../../components/ui';
import DateTile from '../../components/events/DateTile';
import EventCalendar from '../../components/events/EventCalendar';
import { RecentRow, SectionBar, ViewTabs } from '../../components/events/EventRow';
import PageBand from '../../components/ui/PageBand';
import { Pager } from '../../components/programs/ProgramList';
import { useAuth } from '../../context/auth-store';
import { whenText } from '../../lib/events';
import { useMemberMeetings, isMine, answerOf } from '../../lib/memberEvents';
import MemberEventRow from '../../components/events/MemberEventRow';
import FeedbackModal from '../../components/events/FeedbackModal';
import AnnouncementFeed from '../../components/announcements/AnnouncementFeed';
import QRScanner from '../../components/events/QRScanner';

export default function KabEvents() {
    const { user } = useAuth();
    const qc = useQueryClient();
    // ?scan=1 (from the Home "Scan to check in" tile) opens the camera right away
    const [params] = useSearchParams();
    const [scan, setScan] = useState(() => params.get('scan') === '1');
    // ?tab=news (from Home's "All announcements") opens the Announcements tab
    const [filter, setFilter] = useState(() => (params.get('tab') === 'news' ? 'news' : 'upcoming'));
    const [feedbackFor, setFeedbackFor] = useState(null); // event whose feedback is open

    const { data: meetings = [], isLoading } = useMemberMeetings();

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

    const mine = (arr) => isMine(arr, user?._id);
    const upcoming = meetings.filter((m) => !m._past);
    const past = meetings.filter((m) => m._past).reverse();
    const shown = filter === 'past' ? past : upcoming;

    const [now] = useState(() => Date.now());
    const [page, setPage] = useState(1);
    const PAGE = 10;
    const go = (v) => { setFilter(v); setPage(1); };
    const next = upcoming[0];
    const goingTo = upcoming.filter((m) => answerOf(m, user?._id) === 'going').length;
    const attended = meetings.filter((m) => mine(m.checkedIn)).length;

    // One event: the same row the officers see; under it, the member's own choices
    const row = (m) => <MemberEventRow key={m._id} m={m} onFeedback={setFeedbackFor} />;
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