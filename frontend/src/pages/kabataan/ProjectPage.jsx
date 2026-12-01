// One project for KK members: its stage, dates and money used, then its activities as cards (date,
// type, points for attending, venue, money used, photos). Read-only.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMemberBase } from '../../lib/memberBase';
import { PreviewNote } from '../shared/Transparency';
import { ArrowLeft, CalendarDays, Wallet, Layers, MapPin, Star, Images, Users } from 'lucide-react';
import { cn, peso } from '../../lib/utils';
import { memberStageLabel, beneficiaryText } from '../../lib/programs';
import { usePublicPrograms, usedText, datesText, asStage } from '../../lib/publicPrograms';
import { Spinner, EmptyState, Modal, Button } from '../../components/ui';
import { ProgramPicture, StagePill } from '../../components/programs/ProgramList';
import DateTile from '../../components/events/DateTile';
import { UsedBar, PhotoGrid } from './ProgramPage';

const card = 'rounded-2xl border border-border/80 bg-surface shadow-card';
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function ActivityCard({ activity: a, now, onPhotos }) {
  const past = a.endDate && new Date(a.endDate).getTime() < now;
  const photos = (a.photos || []).length;
  const facts = (cls) => (
    <p className={cn('flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem] text-subtle', cls)}>
      <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />{datesText(a.startDate, a.endDate)}</span>
      {a.venue && <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden="true" className="h-4 w-4 shrink-0" />{a.venue}</span>}
      <span className="inline-flex items-center gap-1.5 tabular-nums"><Wallet aria-hidden="true" className="h-4 w-4 shrink-0" />{usedText(a.spent, a.budget)}</span>
    </p>
  );
  const photoBtn = photos > 0 && (
    <button type="button" onClick={onPhotos} className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-3.5 text-sm font-semibold text-fg transition-colors hover:border-primary/40 hover:text-primary">
      <Images aria-hidden="true" className="h-4 w-4" /> Photos ({photos})
    </button>
  );
  return (
    <li className={cn(card, 'p-4 sm:p-5')}>
      <div className="flex gap-3.5 sm:gap-5">
        <DateTile date={a.startDate} past={past} />
        <div className="min-w-0 flex-1 md:flex md:items-start md:justify-between md:gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {a.type && <span className="rounded-md bg-surface2 px-2 py-0.5 text-xs font-bold text-muted">{a.type}</span>}
              {a.points > 0 && <span className="inline-flex items-center gap-1 text-xs font-bold text-accent"><Star aria-hidden="true" className="h-3.5 w-3.5" />Earn {a.points} pts</span>}
            </div>
            <h3 className="mt-1 font-display text-base font-bold leading-snug text-fg sm:text-lg">{a.title}</h3>
            {a.description && <p className="mt-0.5 hidden max-w-[68ch] text-sm text-muted sm:line-clamp-2">{a.description}</p>}
            {facts('mt-2 hidden sm:flex')}
          </div>
          <div className="hidden shrink-0 flex-col items-end gap-3 md:flex">
            <StagePill stage={asStage(a.status)} labelOf={memberStageLabel} />
            {photoBtn}
          </div>
        </div>
      </div>
      <div className="sm:hidden">
        {a.description && <p className="mt-2 line-clamp-2 text-sm text-muted">{a.description}</p>}
        {facts('mt-3 flex')}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 md:hidden">
        <StagePill stage={asStage(a.status)} labelOf={memberStageLabel} className="min-w-0 truncate px-2.5 text-[0.8125rem]" />
        {photoBtn}
      </div>
    </li>
  );
}

export default function KabProjectPage() {
  const { base, preview, programs: allPrograms } = useMemberBase();
  const { id, projectId } = useParams();
  const { data: programs = [], isLoading } = usePublicPrograms();
  const [now] = useState(() => Date.now());
  const [photosOf, setPhotosOf] = useState(null);
  const g = programs.find((x) => x._id === id);
  const p = (g?.projects || []).find((x) => x._id === projectId);

  if (isLoading) return <div className="flex justify-center py-20" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>;
  if (!g || !p) return <EmptyState icon={Layers} title="Project not found" description="It may not be shown to members yet." action={<Link to={g ? `${base}/programs/${id}` : allPrograms} className="font-semibold text-primary">Back</Link>} />;

  const activities = [...(p.activities || [])].sort((x, y) => new Date(x.startDate) - new Date(y.startDate));
  const photo = (p.photos || [])[0]?.url;

  return (
    <div className="space-y-5">
      {preview && <PreviewNote />}
      <Link to={`${base}/programs/${id}`} className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-muted hover:text-fg"><ArrowLeft aria-hidden="true" className="h-4 w-4" /> {g.title}</Link>

      <section className={cn(card, 'p-4 sm:p-6')} aria-labelledby="kproj-title">
        <div className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:items-start sm:gap-x-6">
          {photo ? <img src={photo} alt="" className="h-16 w-16 rounded-xl object-cover sm:row-span-2 sm:h-[130px] sm:w-[200px]" /> : <ProgramPicture program={g} className="h-16 w-16 sm:row-span-2 sm:h-[130px] sm:w-[200px]" />}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <StagePill stage={asStage(p.status)} labelOf={memberStageLabel} />
            <span className="text-sm font-semibold text-subtle">Project of <Link to={`${base}/programs/${id}`} className="text-primary hover:underline">{g.title}</Link></span>
          </div>
          <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
            <h1 id="kproj-title" className="text-balance font-display text-2xl font-bold tracking-[-0.03em] text-fg sm:text-[1.75rem]">{p.title}</h1>
            {p.description && <p className="mt-1.5 max-w-[72ch] text-muted">{p.description}</p>}
            <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-subtle">
              <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4" />{datesText(p.startDate, p.endDate)}</span>
              <span className="inline-flex items-center gap-1.5"><Layers aria-hidden="true" className="h-4 w-4" />{plural(activities.length, 'activity', 'activities')}</span>
              {beneficiaryText(p) && <span className="inline-flex items-center gap-1.5"><Users aria-hidden="true" className="h-4 w-4" />For {beneficiaryText(p)}</span>}
            </p>
            <div className="mt-4 max-w-md">
              <p className="flex items-baseline justify-between gap-3 text-sm tabular-nums">
                <span><b className="text-fg">{peso(p.spent || 0)}</b> <span className="text-muted">used</span></span>
                {p.budget > 0 && <span className="text-muted">of {peso(p.budget)}</span>}
              </p>
              <UsedBar spent={p.spent || 0} budget={p.budget} />
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="kacts-title" className="space-y-3">
        <h2 id="kacts-title" className="font-display text-xl font-bold tracking-[-0.02em] text-fg">Activities</h2>
        {!activities.length ? <div className={cn(card, 'px-4 py-10 text-center text-sm text-muted')}>No activities in this project yet.</div>
          : <ul className="space-y-3">{activities.map((a) => <ActivityCard key={a._id} activity={a} now={now} onPhotos={() => setPhotosOf(a)} />)}</ul>}
      </section>

      {(p.photos || []).length > 0 && (
        <section aria-labelledby="kpphotos" className={cn(card, 'p-4 sm:p-6')}>
          <h2 id="kpphotos" className="mb-4 font-display text-xl font-bold tracking-[-0.02em] text-fg">Photos</h2>
          <PhotoGrid photos={p.photos} />
        </section>
      )}

      {photosOf && (
        <Modal open onClose={() => setPhotosOf(null)} size="lg" title={photosOf.title} footer={<Button variant="outline" onClick={() => setPhotosOf(null)}>Close</Button>}>
          <PhotoGrid photos={photosOf.photos} empty="No photos." />
        </Modal>
      )}
    </div>
  );
}
