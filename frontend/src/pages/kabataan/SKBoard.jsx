// Our SK Officials — the officials as an organizational chart: the SK Chairperson at the top, the
// Secretary and Treasurer under them, then the SK Members, each with the committee they head.
// Committees come from the list the SK Chairperson keeps (Programs & Projects → Committees).
import { useQuery } from '@tanstack/react-query';
import { Landmark, Crown, Mail, Phone, UsersRound, History } from 'lucide-react';
import api from '../../lib/api';
import { Spinner, Avatar, EmptyState } from '../../components/ui';
import { roleLabel, SK_ROLES, HEAD_ROLES, ROLES } from '../../lib/roles';
import { cn } from '../../lib/utils';

function Person({ o, committees, featured = false }) {
  const name = `${o.firstName} ${o.lastName}`;
  return (
    <div className={cn('relative flex w-full flex-col items-center rounded-xl border border-border bg-surface p-5 text-center shadow-card',
      featured ? 'max-w-sm' : 'sm:w-60')}>
      {featured && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 rounded-t-xl bg-gold" />}
      <Avatar name={name} src={o.photo} size="xl" className={cn('ring-4', featured ? 'h-24 w-24 ring-primary/15' : 'h-16 w-16 ring-surface2')} />
      <span className={cn('mt-3 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold',
        featured ? 'bg-accent/10 text-accent' : 'bg-primary/10 text-primary')}>
        {featured && <Crown aria-hidden="true" className="h-3.5 w-3.5" />}{roleLabel(o.role)}
      </span>
      <p className={cn('mt-2 font-extrabold text-fg', featured ? 'text-xl' : 'text-base')}>{name}</p>
      {committees.length > 0 && (
        <ul className="mt-2 space-y-1">
          {committees.map((c) => (
            <li key={c} className="inline-flex items-center gap-1 rounded-md bg-surface2 px-2 py-0.5 text-xs font-semibold text-muted">
              <UsersRound aria-hidden="true" className="h-3 w-3 shrink-0" /> {c}
            </li>
          ))}
        </ul>
      )}
      {(o.email || o.contactNumber) && (
        <div className="mt-3 flex w-full flex-col items-center gap-1 border-t border-border pt-3 text-xs text-subtle">
          {o.email && <a href={`mailto:${o.email}`} className="inline-flex max-w-full items-center gap-1 hover:text-primary"><Mail aria-hidden="true" className="h-3 w-3 shrink-0" /><span className="truncate">{o.email}</span></a>}
          {o.contactNumber && <a href={`tel:${o.contactNumber}`} className="inline-flex items-center gap-1 hover:text-primary"><Phone aria-hidden="true" className="h-3 w-3 shrink-0" /> {o.contactNumber}</a>}
        </div>
      )}
    </div>
  );
}

// A level of the chart, joined to the level above by a line
function Level({ label, children, first = false }) {
  return (
    <section aria-label={label} className="flex flex-col items-center">
      {!first && <span aria-hidden="true" className="h-8 w-px bg-border" />}
      <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-subtle">{label}</h2>
      <div className="flex w-full flex-wrap justify-center gap-4">{children}</div>
    </section>
  );
}

export default function KabSKBoard() {
  const roster = useQuery({
    queryKey: ['members-roster'],
    queryFn: async () => (await api.get('/auth/members')).data.users,
  });
  const termsQ = useQuery({
    queryKey: ['council-terms'],
    queryFn: async () => (await api.get('/council/terms')).data.terms || [],
    staleTime: 5 * 60 * 1000,
  });
  const committeesQ = useQuery({
    queryKey: ['committees'],
    queryFn: async () => (await api.get('/committees')).data.committees || [],
    staleTime: 5 * 60 * 1000,
  });

  const officials = (roster.data || []).filter((u) => SK_ROLES.includes(u.role) && u.isActive !== false);
  const committeesOf = (o) => (committeesQ.data || []).filter((c) => c.head && String(c.head._id || c.head) === String(o._id)).map((c) => c.name);
  const byName = (a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`);

  const head = officials.find((o) => HEAD_ROLES.includes(o.role));
  const middle = [ROLES.SECRETARY, ROLES.TREASURER].map((r) => officials.find((o) => o.role === r)).filter(Boolean);
  const members = officials.filter((o) => o.role === ROLES.KAGAWAD).sort(byName);
  const unheaded = (committeesQ.data || []).filter((c) => !c.head).map((c) => c.name);

  return (
    <div className="space-y-8">
      <div className="text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">
          <Landmark className="h-3.5 w-3.5" /> Sangguniang Kabataan
        </span>
        <h1 className="mt-3 text-3xl font-extrabold text-fg">Our SK Officials</h1>
        <p className="mx-auto mt-2 max-w-xl text-sm text-muted">
          The youth leaders serving Barangay Tawiran, Santa Cruz, Marinduque, and the committee each one heads.
        </p>
        {head?.termStart && head?.termEnd && (
          <p className="mt-2 text-sm font-semibold text-fg">Term {head.termStart}–{head.termEnd}</p>
        )}
      </div>

      {roster.isLoading ? (
        <div className="flex justify-center py-16" role="status"><Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading…</span></div>
      ) : officials.length === 0 ? (
        <EmptyState icon={Landmark} title="No officials listed yet" description="SK officials appear here once their accounts are set up." />
      ) : (
        <div className="flex flex-col items-center">
          {head && <Level label="SK Chairperson" first><Person o={head} committees={committeesOf(head)} featured /></Level>}
          {middle.length > 0 && <Level label="Secretary and Treasurer">{middle.map((o) => <Person key={o._id} o={o} committees={committeesOf(o)} />)}</Level>}
          {members.length > 0 && <Level label="SK Members">{members.map((o) => <Person key={o._id} o={o} committees={committeesOf(o)} />)}</Level>}
          {unheaded.length > 0 && (
            <p className="mt-8 max-w-xl text-center text-xs text-subtle">
              Committees without a head yet: {unheaded.join(', ')}.
            </p>
          )}
        </div>
      )}

      {(termsQ.data || []).length > 0 && (
        <section aria-labelledby="past-councils" className="border-t border-border pt-8">
          <h2 id="past-councils" className="flex items-center justify-center gap-2 text-center text-lg font-bold text-fg"><History aria-hidden="true" className="h-5 w-5 text-primary" /> Past SK officials</h2>
          <ul className="mx-auto mt-4 grid max-w-4xl gap-3 sm:grid-cols-2">
            {termsQ.data.map((t) => (
              <li key={t._id} className="rounded-xl border border-border bg-surface p-4">
                <p className="font-bold text-fg">{t.startYear}–{t.endYear}</p>
                <ul className="mt-2 space-y-1 text-sm">
                  {t.officials.map((o, i) => <li key={i} className="flex justify-between gap-3"><span className="text-fg">{o.name}</span><span className="text-muted">{o.position}</span></li>)}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
