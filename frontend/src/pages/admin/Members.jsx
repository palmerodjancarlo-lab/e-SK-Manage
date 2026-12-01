import { useConfirm } from '../../context/confirm-store';
import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Search, ShieldCheck, ShieldOff, Power, KeyRound, Trash2,
  Eye, EyeOff, UserCheck, Users as UsersIcon, Pencil, History,
} from 'lucide-react';
import ParticipationModal from '../../components/events/ParticipationModal';
import { useLists, withCurrent } from '../../lib/lists';
import api from '../../lib/api';
import {
  PageHeader, Spinner, Badge, Button, Input, Select, Modal,
  Table, THead, TBody, TR, TH, TD, SortableTH, TablePagination, EmptyState,
} from '../../components/ui';
import useTableData from '../../lib/useTableData';
import { roleLabel, HEAD_ROLES, ROLES, isSysadmin } from '../../lib/roles';
import { useAuth } from '../../context/auth-store';
import { hasSubmittedId } from '../../lib/residency';
import IdDocumentViewer from '../../components/account/IdDocumentViewer';
import RecordStamp from '../../components/ui/RecordStamp';
import ArchiveLink from '../../components/ui/ArchiveLink';
import { fullName, SUFFIXES } from '../../lib/names';

const TABS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'kabataan', label: 'Kabataan', test: (u) => u.role === 'kabataan' },
  { key: 'sk', label: 'SK Officials', test: (u) => u.role !== 'kabataan' },
  { key: 'pending', label: 'Awaiting verification', test: (u) => u.role === 'kabataan' && !u.idVerified },
];

// Defined once (not per render) so sorting is only recomputed when data changes
const ACCESSORS = {
  name: (u) => `${u.lastName} ${u.firstName}`,
  role: (u) => roleLabel(u.role),
  joined: (u) => new Date(u.createdAt),
};

function ageOf(u) {
  if (typeof u.age === 'number') return u.age;
  if (!u.birthDate) return null;
  return Math.floor((Date.now() - new Date(u.birthDate).getTime()) / 3.15576e10);
}

function AppointOfficial({ member, onDone }) {
  const [role, setRole] = useState('');
  const m = useMutation({
    mutationFn: () => api.put(`/admin/users/${member._id}/appoint`, { role }),
    onSuccess: (r) => { toast.success(r.data.message); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not appoint.'),
  });
  return (
    <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
      <div className="flex-1">
        <Select label="Make an SK official" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Choose the position…</option>
          <option value="sk_kagawad">SK Member (Kagawad)</option>
          <option value="sk_secretary">SK Secretary</option>
          <option value="sk_treasurer">SK Treasurer</option>
        </Select>
      </div>
      <Button variant="outline" disabled={!role} loading={m.isPending} onClick={() => m.mutate()}>Appoint</Button>
    </div>
  );
}

// The Chairperson corrects a person's details: a misspelled verified name (members can't change it
// themselves once verified), an official's contact number or position. Every change is logged.
function EditDetails({ member, onClose, onSaved }) {
  const official = member.role !== 'kabataan';
  const SITIOS = withCurrent(useLists().sitios, member.purok); // the SK's list (Maintenance)
  const [f, setF] = useState({
    firstName: member.firstName || '', middleName: member.middleName || '', lastName: member.lastName || '', suffix: member.suffix || '',
    contactNumber: member.contactNumber || '', purok: member.purok || '', address: member.address || '', position: member.position || '',
  });
  const on = (e) => setF((x) => ({ ...x, [e.target.name]: e.target.value }));
  const m = useMutation({
    mutationFn: () => api.put(`/admin/users/${member._id}`, { ...f, ...(official ? {} : { position: undefined }) }),
    onSuccess: (r) => { toast.success('Details saved. The change is kept in the Audit Logs.'); onSaved(r.data.user); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save the details.'),
  });
  const submit = (e) => {
    e.preventDefault();
    if (!f.firstName.trim() || !f.lastName.trim()) return toast.error('Enter the first and last name.');
    m.mutate();
  };
  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-border p-4" noValidate>
      <p className="text-sm font-semibold text-fg">Edit details</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="First name" name="firstName" value={f.firstName} onChange={on} maxLength={60} />
        <Input label="Last name" name="lastName" value={f.lastName} onChange={on} maxLength={60} />
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <Input label="Middle name (optional)" name="middleName" value={f.middleName} onChange={on} maxLength={60} />
        <Select label="Suffix" name="suffix" value={f.suffix} onChange={on}>
          <option value="">None</option>
          {SUFFIXES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Contact number" name="contactNumber" value={f.contactNumber} onChange={on} inputMode="tel" placeholder="09171234567" />
        {official
          ? <Input label="Position title (optional)" name="position" value={f.position} onChange={on} maxLength={60} placeholder="e.g. Committee on Sports" />
          : <Select label="Sitio" name="purok" value={f.purok} onChange={on}><option value="">Choose…</option>{SITIOS.map((s) => <option key={s} value={s}>{s}</option>)}</Select>}
      </div>
      <Input label="House no. / landmark" name="address" value={f.address} onChange={on} maxLength={200} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={m.isPending}>Save details</Button>
      </div>
    </form>
  );
}

// An officer who is no longer an officer becomes a KK member again
function EndOfficial({ member, onDone }) {
  const confirm = useConfirm();
  const m = useMutation({
    mutationFn: () => api.put(`/admin/users/${member._id}/make-kabataan`),
    onSuccess: (r) => { toast.success(r.data.message); onDone(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not change the position.'),
  });
  return (
    <div className="mt-4 flex flex-col gap-2 rounded-xl border border-border p-3 sm:flex-row sm:items-center">
      <p className="flex-1 text-sm text-muted">No longer an SK officer (term ended, resigned or replaced)? Their account becomes a KK member again. Their records stay.</p>
      <Button variant="outline" loading={m.isPending}
        onClick={async () => { if (await confirm({ title: `Make ${member.firstName} a KK member?`, message: `${member.firstName} ${member.lastName} will no longer be an SK officer and will use the member portal. Everything they recorded stays.`, confirmLabel: 'Make KK member' })) m.mutate(); }}>
        Make KK member
      </Button>
    </div>
  );
}

export default function Members() {
  const qc = useQueryClient();
  const { user: me } = useAuth();
  // The technical administrator manages accounts only (no residency, appointments or personal details)
  const tech = isSysadmin(me?.role);
  // ?tab=pending opens straight to the review queue (dashboard links here)
  const [params] = useSearchParams();
  const [tab, setTab] = useState(() => (TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'all'));
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState(null); // a member's participation history (SRS M6 a)
  const [showId, setShowId] = useState(false);
  const [newPass, setNewPass] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => (await api.get('/admin/users')).data.users,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['admin-users'] });
    qc.invalidateQueries({ queryKey: ['admin-stats'] });
  };

  const verifyM = useMutation({
    mutationFn: ({ id, verified }) => api.put(`/admin/users/${id}/verify`, { verified }),
    onSuccess: (_r, v) => { toast.success(v.verified ? 'Resident verified.' : 'Verification removed.'); refresh(); syncSelected(v.id, { idVerified: v.verified }); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const toggleM = useMutation({
    mutationFn: (id) => api.put(`/admin/users/${id}/toggle`),
    onSuccess: (r) => { toast.success(r.data.message); refresh(); syncSelected(r.data.user._id, { isActive: r.data.user.isActive }); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const resetM = useMutation({
    mutationFn: ({ id, newPassword }) => api.put(`/admin/users/${id}/reset-password`, { newPassword }),
    onSuccess: () => { toast.success('Password reset.'); setNewPass(''); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });
  const deleteM = useMutation({
    mutationFn: (id) => api.delete(`/admin/users/${id}`),
    onSuccess: () => { toast.success('Account moved to the Archive.'); setSelected(null); setConfirmDelete(false); refresh(); },
    onError: (e) => toast.error(e.response?.data?.message || 'Failed.'),
  });

  function syncSelected(id, patch) {
    setSelected((s) => (s && s._id === id ? { ...s, ...patch } : s));
  }

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const inTab = TABS.find((t) => t.key === tab).test;
    return users.filter((u) => {
      if (!inTab(u)) return false;
      if (role && u.role !== role) return false;
      if (!term) return true;
      return (
        `${u.firstName} ${u.lastName}`.toLowerCase().includes(term) ||
        (u.email || '').toLowerCase().includes(term)
      );
    });
  }, [users, tab, q, role]);

  const table = useTableData(filtered, { accessors: ACCESSORS, initialSort: { key: 'name', dir: 'asc' }, pageSize: 15 });
  const pendingCount = users.filter(TABS[3].test).length;
  const openManage = (u) => { setSelected(u); setNewPass(''); setConfirmDelete(false); setShowId(false); setEditing(false); };

  return (
    <>
      <PageHeader
        title="Member Registry"
        description="Verify a resident’s residency before they get full access."
        actions={<ArchiveLink tab="users" />}
      />

      {pendingCount > 0 && tab !== 'pending' && !tech && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-gold/70 bg-gold/15 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-3 text-sm font-medium text-fg">
            <UserCheck aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
            {pendingCount} kabataan {pendingCount === 1 ? 'is' : 'are'} waiting for residency verification.
          </p>
          <Button size="sm" variant="outline" onClick={() => setTab('pending')}>Review now</Button>
        </div>
      )}

      {/* Controls */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface2 p-1 [scrollbar-width:thin] [&>*]:shrink-0 [&>*]:whitespace-nowrap" role="group" aria-label="Filter members">
          {TABS.map((t) => {
            const count = users.filter(t.test).length;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(t.key)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors ${
                  active ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg'
                }`}
              >
                {t.label}
                <span className="rounded bg-surface2 px-1.5 text-xs tabular-nums text-muted">{count}</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row lg:w-[30rem]">
          <div className="sm:w-48 sm:shrink-0">
            <Select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">All roles</option>
              {[ROLES.CHAIR, ROLES.SECRETARY, ROLES.TREASURER, ROLES.KAGAWAD, ROLES.KABATAAN].map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
            </Select>
          </div>
          <Input aria-label="Search members by name or email" placeholder="Search name or email…" value={q}
            onChange={(e) => setQ(e.target.value)} leftIcon={<Search className="h-4 w-4" />} type="search" />
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center rounded-xl border border-border bg-surface py-16" role="status">
          <Spinner className="h-7 w-7 text-primary" /><span className="sr-only">Loading members…</span>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title={q ? 'No members match your search' : tab === 'pending' ? 'Everyone is verified' : 'No members yet'}
          description={q ? 'Check the spelling or search by email instead.' : tab === 'pending' ? 'There are no residency documents waiting for review.' : 'Kabataan appear here after they register.'}
          action={(q || role || tab !== 'all') && <Button variant="outline" onClick={() => { setQ(''); setRole(''); setTab('all'); }}>Show all members</Button>}
        />
      ) : (
        <Table
          label="Members"
          stack
          footer={<TablePagination page={table.page} pageCount={table.pageCount} total={table.total} pageSize={table.pageSize} onPage={table.setPage} noun="members" />}
        >
          <THead>
            <TR>
              <SortableTH sortKey="name" sort={table.sort} onSort={table.toggleSort}>Name</SortableTH>
              <SortableTH sortKey="role" sort={table.sort} onSort={table.toggleSort}>Role</SortableTH>
              <TH>Status</TH>
              <TH className="text-right"><span className="sr-only">Actions</span></TH>
            </TR>
          </THead>
          <TBody>
            {table.pageRows.map((u) => (
              <TR key={u._id}>
                <TD label="Name">
                  <div className="font-semibold text-fg">{fullName(u)}</div>
                  <div className="break-all text-xs text-subtle">{u.email}</div>
                </TD>
                <TD label="Role">
                  <Badge variant={HEAD_ROLES.includes(u.role) ? 'primary' : u.role === 'kabataan' ? 'info' : 'accent'}>
                    {roleLabel(u.role)}
                  </Badge>
                </TD>
                <TD label="Status">
                  <div className="flex flex-wrap justify-end gap-1.5 sm:justify-start">
                    {!u.isActive && <Badge variant="default">Inactive</Badge>}
                    {u.kkStatus === 'former' && <Badge variant="default" title="Over 30: no longer a KK member. The account and earlier points stay.">Former KK member</Badge>}
                    {u.role === 'kabataan' && u.kkStatus !== 'former' && (
                      <Badge variant={u.idVerified ? 'success' : 'warning'}>
                        {u.idVerified ? 'Verified' : hasSubmittedId(u) ? 'ID submitted' : 'No ID yet'}
                      </Badge>
                    )}
                    {u.isPWD && <Badge variant="info">PWD</Badge>}
                  </div>
                </TD>
                <TD className="text-right">
                  <Button size="sm" variant="outline" onClick={() => openManage(u)} aria-label={`Manage ${u.firstName} ${u.lastName}`}>
                    Manage
                  </Button>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}

      {/* Manage modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? fullName(selected) : ''}
        description={selected ? `${roleLabel(selected.role)} · ${selected.email}` : ''}
        size="lg"
      >
        {selected && (
          <div className="space-y-6">
            {/* Details (personal: not shown to the technical administrator) */}
            {!tech && <>
            <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              <Detail label="Sex" value={selected.sex || '—'} />
              <Detail label="Age" value={ageOf(selected) ?? '—'} />
              <Detail label="Civil status" value={selected.civilStatus || '—'} />
              <Detail label="Sitio" value={selected.purok || '—'} />
              <Detail label="Contact" value={selected.contactNumber || '—'} />
              <Detail label="PWD" value={selected.isPWD ? 'Yes' : 'No'} />
              <Detail label="Address" value={selected.address || '—'} className="col-span-2 sm:col-span-3" />
            </div>
            <RecordStamp record={selected} className="-mt-3" />
            {selected.role !== 'system_admin' && (editing
              ? <EditDetails key={selected._id} member={selected} onClose={() => setEditing(false)}
                  onSaved={(u) => { setEditing(false); refresh(); syncSelected(selected._id, u); }} />
              : <Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> Edit details</Button>)}
            {selected.role === 'kabataan' && (
              <Button variant="outline" size="sm" className="ml-2" onClick={() => setHistory({ id: selected._id, name: fullName(selected) })}><History className="h-4 w-4" /> Participation history</Button>
            )}
            </>}
            {selected.kkStatus === 'former' && (
              <p className="rounded-xl border border-border bg-surface2/50 p-3 text-sm text-muted">Over 30, so no longer a KK member. The account, history and earlier points stay; no new points are earned.</p>
            )}

            {/* Residency verification (kabataan only) */}
            {selected.role === 'kabataan' && !tech && (
              <div className="rounded-xl border border-border bg-surface2/50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-fg">Residency verification</p>
                    <p className="text-xs text-muted">
                      {selected.idVerified ? 'This resident is verified.' : 'Review their ID/residency proof, then verify.'}
                    </p>
                  </div>
                  {hasSubmittedId(selected) ? (
                    <Button variant="outline" size="sm" onClick={() => setShowId((v) => !v)} aria-expanded={showId}>
                      {showId ? <><EyeOff className="h-4 w-4" /> Hide document</> : <><Eye className="h-4 w-4" /> View document</>}
                    </Button>
                  ) : (
                    <Badge variant="default">No ID uploaded</Badge>
                  )}
                </div>
                {hasSubmittedId(selected) && (
                  <p className="mt-2 text-xs text-muted">
                    {selected.idType || 'Document type not specified'}
                    {selected.idSubmittedAt && ` · submitted ${new Date(selected.idSubmittedAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}`}
                  </p>
                )}
                {showId && (
                  <div className="mt-3">
                    <IdDocumentViewer key={selected._id} endpoint={`/admin/users/${selected._id}/id-document`} />
                    <p className="mt-1.5 text-xs text-subtle">Personal data. Each view is recorded in the Audit Logs.</p>
                  </div>
                )}
                <div className="mt-3">
                  {selected.idVerified ? (
                    <Button variant="ghost" loading={verifyM.isPending}
                      onClick={() => verifyM.mutate({ id: selected._id, verified: false })}>
                      <ShieldOff className="h-4 w-4" /> Remove verification
                    </Button>
                  ) : (
                    <Button loading={verifyM.isPending}
                      onClick={() => verifyM.mutate({ id: selected._id, verified: true })}>
                      <ShieldCheck className="h-4 w-4" /> Verify resident
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Account actions (the technical account is changed only by a technical administrator) */}
            {selected.role === 'system_admin' && !tech ? (
              <p className="rounded-xl border border-border p-4 text-sm text-muted">This is the technical administrator account. Only a technical administrator can change it.</p>
            ) : (
            <div className="rounded-xl border border-border p-4">
              <p className="mb-3 text-sm font-semibold text-fg">Account</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" loading={toggleM.isPending} onClick={() => toggleM.mutate(selected._id)}>
                  <Power className="h-4 w-4" /> {selected.isActive ? 'Deactivate' : 'Activate'}
                </Button>
                {!confirmDelete ? (
                  <Button variant="ghost" onClick={() => setConfirmDelete(true)} className="text-danger hover:bg-danger/10">
                    <Trash2 className="h-4 w-4" /> Remove
                  </Button>
                ) : (
                  <Button variant="danger" loading={deleteM.isPending} onClick={() => deleteM.mutate(selected._id)}>
                    <Trash2 className="h-4 w-4" /> Move to Archive
                  </Button>
                )}
              </div>

              {/* A verified KK member elected or appointed to the SK becomes an official (ISO evaluators) */}
              {!tech && selected.role === 'kabataan' && selected.idVerified && <AppointOfficial member={selected} onDone={() => { setSelected(null); refresh(); }} />}
              {!tech && ['sk_secretary', 'sk_treasurer', 'sk_kagawad'].includes(selected.role) && <EndOfficial member={selected} onDone={() => { setSelected(null); refresh(); }} />}

              {/* Reset password — kabataan only; SK officials change their own (ISO evaluators) */}
              {selected.role === 'kabataan' && (
              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Input label="Reset password" type="text" placeholder="New password (min 12 characters)"
                    value={newPass} onChange={(e) => setNewPass(e.target.value)}
                    leftIcon={<KeyRound className="h-4 w-4" />} />
                </div>
                <Button variant="outline" loading={resetM.isPending}
                  disabled={newPass.length < 12}
                  onClick={() => resetM.mutate({ id: selected._id, newPassword: newPass })}>
                  Set password
                </Button>
              </div>
              )}
            </div>
            )}
          </div>
        )}
      </Modal>
      {history && <ParticipationModal userId={history.id} name={history.name} onClose={() => setHistory(null)} />}
    </>
  );
}

function Detail({ label, value, className = '' }) {
  return (
    <div className={className}>
      <p className="text-xs font-medium uppercase tracking-wide text-subtle">{label}</p>
      <p className="mt-0.5 font-medium text-fg">{value}</p>
    </div>
  );
}