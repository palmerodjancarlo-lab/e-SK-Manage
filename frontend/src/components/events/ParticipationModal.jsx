// One KK Member's whole participation (SRS M6 a: "SK Officials view participation history"; M6 b:
// "monitor participation records and points"): the events and program activities they attended,
// what they volunteered for and signed up to, and their points. Every SK official can open it.
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, ClipboardCheck, HandHeart, ClipboardList, Star } from 'lucide-react';
import api from '../../lib/api';
import { Modal, Spinner, Badge } from '../ui';

const day = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const num = (n) => Number(n || 0).toLocaleString('en-PH');
const TYPE = { earned: 'Attended', awarded: 'Given by an officer', held: 'Held until residency is verified', redeemed: 'Spent' };

function Section({ icon, title, count, empty, children }) {
  const Icon = icon;
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 text-sm font-bold text-fg">
        <Icon aria-hidden="true" className="h-4 w-4 text-primary" /> {title}
        <span className="text-xs font-semibold text-muted">{num(count)}</span>
      </h3>
      {count ? <ul className="divide-y divide-border rounded-xl border border-border">{children}</ul>
        : <p className="rounded-xl border border-dashed border-border px-3 py-3 text-sm text-muted">{empty}</p>}
    </section>
  );
}

function Row({ title, sub, right }) {
  return (
    <li className="flex items-start gap-3 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-fg">{title}</p>
        {sub && <p className="text-xs text-muted">{sub}</p>}
      </div>
      {right && <span className="shrink-0 text-right text-xs text-muted">{right}</span>}
    </li>
  );
}

export default function ParticipationModal({ userId, name, onClose }) {
  const q = useQuery({
    queryKey: ['participation', userId], enabled: !!userId,
    queryFn: async () => (await api.get(`/meetings/participation/${userId}`)).data,
  });
  const d = q.data;
  const m = d?.member;
  return (
    <Modal open onClose={onClose} size="lg" title={m?.name || name || 'Participation history'}
      description={m ? [m.purok && `Sitio ${m.purok}`, m.age != null && `${m.age} years old`, m.verified ? 'Residency verified' : 'Residency not yet verified'].filter(Boolean).join(' · ') : 'Participation history'}>
      {q.isLoading ? <div className="flex justify-center py-10"><Spinner className="h-6 w-6 text-primary" /></div>
        : q.isError ? <p className="text-sm text-danger">{q.error?.response?.data?.message || 'Couldn’t load the participation history.'}</p>
          : (
            <div className="space-y-5">
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ['Events attended', d.events.length],
                  ['Activities attended', d.activities.length],
                  [`Points in ${d.points.year}`, d.points.earnedThisYear],
                  ['Points left to spend', d.points.left],
                ].map(([label, value]) => (
                  <li key={label} className="rounded-xl border border-border px-3 py-2">
                    <span className="block font-display text-xl font-bold tabular-nums text-fg">{num(value)}</span>
                    <span className="block text-xs text-muted">{label}</span>
                  </li>
                ))}
              </ul>
              {d.points.held > 0 && <p className="-mt-2 text-xs text-warning">{num(d.points.held)} points are held until the SK Chairperson verifies this member’s residency.</p>}

              <Section icon={CalendarCheck} title="Events attended" count={d.events.length} empty="No event attended yet.">
                {d.events.map((e) => <Row key={e._id} title={e.title} sub={[e.type, day(e.date)].filter(Boolean).join(' · ')} right={e.how} />)}
              </Section>
              <Section icon={ClipboardCheck} title="Program activities attended" count={d.activities.length} empty="No program activity attended yet.">
                {d.activities.map((a) => <Row key={a._id} title={a.title} sub={[a.program, day(a.date)].filter(Boolean).join(' · ')} right={`${a.days}/${a.totalDays} day${a.totalDays === 1 ? '' : 's'}`} />)}
              </Section>
              <Section icon={HandHeart} title="Volunteered" count={d.volunteered.length} empty="Hasn’t volunteered yet.">
                {d.volunteered.map((v) => <Row key={v._id} title={v.title} sub={[day(v.date), v.note].filter(Boolean).join(' · ')} />)}
              </Section>
              <Section icon={ClipboardList} title="Signed up" count={d.signups.length} empty="Hasn’t signed up through an announcement.">
                {d.signups.map((r) => <Row key={r._id} title={r.title} sub={day(r.at)} right={r.pointsGiven ? <Badge variant="success">Points given</Badge> : null} />)}
              </Section>
              <Section icon={Star} title="Latest points" count={d.points.recent.length} empty="No points yet.">
                {d.points.recent.map((p) => <Row key={p._id} title={p.reason || TYPE[p.type] || 'Points'} sub={`${TYPE[p.type] || p.type} · ${day(p.at)}`} right={<span className={p.type === 'redeemed' ? 'font-bold text-danger' : 'font-bold text-fg'}>{p.type === 'redeemed' ? '−' : '+'}{num(p.points)}</span>} />)}
              </Section>
            </div>
          )}
    </Modal>
  );
}
