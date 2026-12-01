// Attendance of one event: who checked in (QR) or was marked present by an officer,
// plus the softcopies — Excel, Print/PDF and a blank sign-in sheet for the venue.
// The Secretary and the Chairperson keep the attendance (mark present, remove, sheets); when the
// Secretary is busy, the Secretary or the Chairperson asks SK Members to take it for one event (team,
// 2026-12-01). Other SK Members see the live list only. Downloads are written to the audit logs.
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { FileSpreadsheet, Printer, ClipboardList, UserPlus, X, QrCode, UserCheck, Users, Hourglass, ListChecks, Search } from 'lucide-react';
import api from '../../lib/api';
import { Button, Select, Avatar, Badge, Spinner, EmptyState, Input } from '../ui';
import { useLists } from '../../lib/lists';
import { audienceText } from '../../lib/audience';
import { downloadEventAttendanceXlsx, printEventAttendance, printSignInSheet } from '../../lib/attendance';
import { roleLabel, SK_ROLES as OFFICIAL, ROLES } from '../../lib/roles';
import { useAuth } from '../../context/auth-store';
import { useConfirm } from '../../context/confirm-store';

// Why a member can't attend this event (its sitios / sex), or '' when they can — same rule as the server
const notFor = (a, u) => {
  if ((a?.sitios || []).length && !a.sitios.includes(u.purok)) return `lives in ${u.purok || 'no sitio given'}`;
  if (a?.openToSex && a.openToSex !== 'all' && u.sex !== a.openToSex) return u.sex ? `${u.sex.toLowerCase()}` : 'sex not given';
  return '';
};
const time = (d) => (d ? new Date(d).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }) : '');

// Who keeps the attendance records (same as the server)
const KEEPERS = [ROLES.ADMIN, ROLES.CHAIR, ROLES.SECRETARY];

export default function AttendancePanel({ meetingId, audience }) {
  const { user } = useAuth();
  const head = KEEPERS.includes(user?.role); // the Secretary or the Chairperson
  const [takers, setTakers] = useState(() => (audience?.attendanceTakers || []).map((x) => String(x?._id || x)));
  const assigned = takers.includes(String(user?._id));
  const keeper = head || assigned;
  const [taker, setTaker] = useState('');
  const confirm = useConfirm();
  const qc = useQueryClient();
  const [userId, setUserId] = useState('');
  const [busy, setBusy] = useState(''); // which download is being prepared

  const listQ = useQuery({
    queryKey: ['meeting-checkins', meetingId],
    queryFn: async () => (await api.get(`/meetings/${meetingId}/checkins`)).data.checkedIn || [],
  });
  const rosterQ = useQuery({
    queryKey: ['kabataan-roster'],
    queryFn: async () => (await api.get('/auth/members', { params: { role: 'kabataan' } })).data.users || [],
  });
  const councilQ = useQuery({
    queryKey: ['members-roster-all'],
    queryFn: async () => (await api.get('/auth/members')).data.users || [],
  });
  const rows = useMemo(() => [...(listQ.data || [])].sort((a, b) => new Date(a.checkedInAt) - new Date(b.checkedInAt)), [listQ.data]);
  // SK officials and kabataan are listed (and numbered) separately
  const isOff = (c) => !!(c.official || OFFICIAL.includes(c.user?.role));
  const kabRows = rows.filter((c) => !isOff(c));
  const offRows = rows.filter(isOff);
  const present = new Set(rows.map((c) => String(c.user?._id || c.user)));
  const byName = (a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`);
  const waiting = (rosterQ.data || []).filter((u) => u.isActive !== false && !present.has(String(u._id))).sort(byName);
  // Members the event isn't for (its sitios / sex, from their registration) can't be marked present
  const notYet = waiting.filter((u) => !notFor(audience, u));
  const outside = waiting.filter((u) => notFor(audience, u));
  const officialsNotYet = (councilQ.data || []).filter((u) => OFFICIAL.includes(u.role) && u.isActive !== false && !present.has(String(u._id))).sort(byName);

  const refresh = () => ['meeting-checkins', 'meeting', 'meetings'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const markM = useMutation({
    mutationFn: () => api.post(`/meetings/${meetingId}/mark-present`, { userId }),
    onSuccess: (r) => { toast.success(r.data.message || 'Marked present.'); setUserId(''); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not mark present.'),
  });
  // who else takes the attendance at this event (SK Members the Secretary or Chairperson asked)
  const takersM = useMutation({
    mutationFn: (ids) => api.put(`/meetings/${meetingId}/attendance-takers`, { userIds: ids }),
    onSuccess: (r) => { toast.success(r.data.message); setTakers((r.data.attendanceTakers || []).map(String)); setTaker(''); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save who takes attendance.'),
  });
  const skMembers = (councilQ.data || []).filter((u) => u.role === ROLES.KAGAWAD && u.isActive !== false).sort(byName);
  const removeM = useMutation({
    mutationFn: (uid) => api.delete(`/meetings/${meetingId}/checkins/${uid}`),
    onSuccess: (r) => { toast.success(r.data.message || 'Removed.'); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not remove.'),
  });

  // Fetch the sheet data (this is the audit-logged step), then build the file
  const download = async (kind) => {
    setBusy(kind);
    try {
      const { data } = await api.get(`/meetings/${meetingId}/attendance-sheet`, { params: { kind: kind === 'signin' ? 'signin' : 'attendance' } });
      if (kind === 'xlsx') downloadEventAttendanceXlsx(data);
      else {
        const ok = kind === 'signin' ? printSignInSheet(data) : printEventAttendance(data);
        if (!ok) toast.error('Allow pop-ups to print.');
      }
    } catch (e) {
      toast.error(e.response?.data?.message || 'Could not prepare the sheet.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-4">
      {!keeper && <p className="rounded-xl border border-border bg-surface2/50 p-3 text-sm text-muted">The SK Secretary keeps the attendance. Here you can see who has checked in with the QR code. If the Secretary asks you to take it for this event, you can mark members present here.</p>}
      {assigned && !head && <p className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-sm text-fg">You were asked to take the attendance at this event. Mark members present below, or let them scan the QR code.</p>}
      {head && (
        <div className="rounded-xl border border-border p-3">
          <p className="text-sm font-semibold text-fg">Who else takes attendance</p>
          <p className="text-xs text-muted">The SK Secretary takes it. If the Secretary is busy or away, ask an SK Member to take it for this event; they get a notification.</p>
          {takers.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {takers.map((id) => {
                const u = skMembers.find((x) => String(x._id) === id);
                return (
                  <li key={id} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface2/60 py-1 pl-3 pr-1 text-sm text-fg">
                    {u ? `${u.firstName} ${u.lastName}` : 'SK Member'}
                    <button type="button" aria-label={`Stop ${u ? u.firstName : 'this member'} from taking attendance`} disabled={takersM.isPending}
                      onClick={() => takersM.mutate(takers.filter((x) => x !== id))}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-danger/10 hover:text-danger"><X aria-hidden="true" className="h-3.5 w-3.5" /></button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div className="min-w-[12rem] flex-1">
              <Select aria-label="SK Member to take attendance" value={taker} onChange={(e) => setTaker(e.target.value)}>
                <option value="">{skMembers.length ? 'Choose an SK Member…' : 'No active SK Member account'}</option>
                {skMembers.filter((u) => !takers.includes(String(u._id))).map((u) => <option key={u._id} value={u._id}>{u.firstName} {u.lastName}</option>)}
              </Select>
            </div>
            <Button size="sm" variant="outline" disabled={!taker} loading={takersM.isPending} onClick={() => takersM.mutate([...takers, taker])}><UserCheck className="h-4 w-4" /> Assign</Button>
          </div>
        </div>
      )}
      {keeper && <>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" loading={busy === 'xlsx'} disabled={!rows.length} onClick={() => download('xlsx')}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
        <Button size="sm" variant="outline" loading={busy === 'print'} disabled={!rows.length} onClick={() => download('print')}><Printer className="h-4 w-4" /> Print / PDF</Button>
        <Button size="sm" variant="outline" loading={busy === 'signin'} onClick={() => download('signin')}><ClipboardList className="h-4 w-4" /> Blank sign-in sheet</Button>
      </div>

      <form className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[1fr_auto] sm:items-end"
        onSubmit={(e) => { e.preventDefault(); if (userId && !markM.isPending) markM.mutate(); }}>
        <Select label="Mark someone present (no phone or couldn’t scan)" value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">{rosterQ.isLoading ? 'Loading members…' : notYet.length || officialsNotYet.length ? 'Choose who…' : 'Everyone is already on the list'}</option>
          {notYet.length > 0 && (
            <optgroup label="Kabataan">
              {notYet.map((u) => <option key={u._id} value={u._id}>{u.lastName}, {u.firstName}{u.purok ? ` · ${u.purok}` : ''}{u.idVerified ? '' : ' (not yet verified)'}</option>)}
            </optgroup>
          )}
          {outside.length > 0 && (
            <optgroup label={`Not for this event (${audienceText(audience)})`}>
              {outside.map((u) => <option key={u._id} value={u._id} disabled>{u.lastName}, {u.firstName} · {notFor(audience, u)}</option>)}
            </optgroup>
          )}
          {officialsNotYet.length > 0 && (
            <optgroup label="SK officials">
              {officialsNotYet.map((u) => <option key={u._id} value={u._id}>{u.lastName}, {u.firstName} · {roleLabel(u.role)}</option>)}
            </optgroup>
          )}
        </Select>
        <Button type="submit" loading={markM.isPending} disabled={!userId}><UserPlus className="h-4 w-4" /> Mark present</Button>
      </form>

      <MarkMany meetingId={meetingId} members={notYet} outside={outside.length} audience={audience} loading={rosterQ.isLoading} onDone={refresh} />
      </>}

      {listQ.isLoading ? <div className="flex justify-center py-6" role="status"><Spinner className="h-6 w-6 text-primary" /><span className="sr-only">Loading…</span></div>
        : rows.length === 0 ? <EmptyState icon={Users} title="No one yet" description={keeper ? 'Members who scan the QR, or whom you mark present, appear here.' : 'Members who scan the QR appear here.'} />
        : (
          <div className="space-y-4">
            <AttendeeList title="Kabataan" rows={kabRows} empty="No kabataan yet." onRemove={!keeper ? undefined : async (u, name) => { if (await confirm({ title: 'Remove from attendance?', message: `${name} will be removed from this event's attendance and the points they earned for it are taken back.`, confirmLabel: 'Remove', danger: true })) removeM.mutate(u._id); }} />
            <AttendeeList title="SK officials" rows={offRows} official empty="No SK official has checked in yet." onRemove={!keeper ? undefined : async (u, name) => { if (await confirm({ title: 'Remove from attendance?', message: `${name} will be removed from this event's attendance.`, confirmLabel: 'Remove', danger: true })) removeM.mutate(u._id); }} />
          </div>
        )}
      {keeper && <p className="text-xs text-subtle">Attendance sheets contain members’ personal details. Every download is recorded in the Audit Logs.</p>}
    </div>
  );
}

/* Tick several members from the list and mark them present at once (the ISO evaluators:
   no need to give points one by one). Filters by name and sitio. */
function MarkMany({ meetingId, members, outside = 0, audience, loading, onDone }) {
  const { sitios: SITIOS } = useLists(); // the SK's list (Maintenance)
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sitio, setSitio] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const term = q.trim().toLowerCase();
  const shown = members.filter((u) => (!sitio || u.purok === sitio) && (!term || `${u.firstName} ${u.lastName}`.toLowerCase().includes(term)));
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShown = shown.length > 0 && shown.every((u) => picked.has(String(u._id)));
  const m = useMutation({
    mutationFn: () => api.post(`/meetings/${meetingId}/mark-present-many`, { userIds: [...picked] }),
    onSuccess: (r) => { toast.success(r.data.message || 'Marked present.'); setPicked(new Set()); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not mark present.'),
  });
  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} disabled={loading || !members.length}>
        <ListChecks className="h-4 w-4" /> Mark several from the member list
      </Button>
    );
  }
  return (
    <section aria-label="Mark several present" className="space-y-3 rounded-xl border border-border p-3">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <Input aria-label="Search members" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} leftIcon={<Search className="h-4 w-4" />} />
        <Select aria-label="Sitio" value={sitio} onChange={(e) => setSitio(e.target.value)}>
          <option value="">All sitios</option>
          {SITIOS.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      </div>
      {outside > 0 && <p className="text-xs text-muted">{audienceText(audience)}: {outside} member{outside === 1 ? '' : 's'} from other sitios or of the other sex are not listed.</p>}
      <label className="flex items-center gap-2 text-sm font-medium text-fg">
        <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={allShown} disabled={!shown.length}
          onChange={() => setPicked((s) => { const n = new Set(s); shown.forEach((u) => (allShown ? n.delete(String(u._id)) : n.add(String(u._id)))); return n; })} />
        Select all shown ({shown.length})
      </label>
      <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {shown.length === 0 ? <li className="px-3 py-4 text-center text-sm text-muted">No members match.</li> : shown.map((u) => (
          <li key={u._id}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface2/60">
              <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--primary))]" checked={picked.has(String(u._id))} onChange={() => toggle(String(u._id))} />
              <span className="min-w-0 flex-1 truncate text-sm text-fg">{u.lastName}, {u.firstName}</span>
              <span className="shrink-0 text-xs text-muted">{u.purok || '—'}{u.idVerified ? '' : ' · not yet verified'}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => { setOpen(false); setPicked(new Set()); }}>Close</Button>
        <Button size="sm" disabled={!picked.size} loading={m.isPending} onClick={() => m.mutate()}><UserCheck className="h-4 w-4" /> Mark {picked.size || ''} present</Button>
      </div>
    </section>
  );
}

/* One attendance list (kabataan or SK officials), numbered on its own */
function AttendeeList({ title, rows, official = false, empty, onRemove }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-2 flex items-baseline justify-between text-sm font-semibold text-fg">
        {title} <span className="text-xs font-normal text-subtle">{rows.length} present</span>
      </h3>
      {rows.length === 0 ? <p className="rounded-xl border border-dashed border-border px-3 py-3 text-center text-xs text-subtle">{empty}</p> : (
        <ol className="max-h-[40vh] divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {rows.map((c, i) => {
            const u = c.user || {};
            const name = `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Deleted member';
            const manual = c.method === 'manual';
            return (
              <li key={c._id || i} className="flex items-center gap-3 px-3 py-2">
                <span className="w-6 text-right text-xs tabular-nums text-subtle">{i + 1}</span>
                <Avatar name={name} src={u.photo} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-fg">{name}</p>
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-subtle">
                    <span>{[official ? '' : u.purok, time(c.checkedInAt)].filter(Boolean).join(' · ')}</span>
                    <span className="inline-flex items-center gap-1">{manual ? <UserCheck aria-hidden="true" className="h-3 w-3" /> : <QrCode aria-hidden="true" className="h-3 w-3" />}{manual ? `Marked${c.markedBy?.firstName ? ` by ${c.markedBy.firstName}` : ''}` : 'QR'}</span>
                  </p>
                </div>
                {official
                  ? <Badge variant="primary">{roleLabel(u.role)}</Badge>
                  : u.idVerified === false && <Badge variant="warning"><Hourglass className="h-3 w-3" /> <span className="sm:hidden">Held</span><span className="hidden sm:inline">Points held</span></Badge>}
                {onRemove && <button type="button" aria-label={`Remove ${name} from the attendance`} onClick={() => onRemove(u, name)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger">
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
