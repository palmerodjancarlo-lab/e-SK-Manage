// src/pages/sk/ReportsHub.jsx — Plans & Reports (Chairperson + Treasurer)
// cspell:words ABYIP abyip CBYDP cbydp Barangay
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Trash2, ScrollText, FolderOpen } from 'lucide-react';
import api from '../../lib/api';
import {
  PageHeader, Spinner, Badge, Button, EmptyState, Modal, IconButton,
  Table, THead, TBody, TR, TH, TD,
} from '../../components/ui';
import { useAuth } from '../../context/auth-store';
import { isHead, roleLabel, ROLES } from '../../lib/roles';
import ReportTasks from '../../components/reports/ReportTasks';
import { REPORT_STATUS_LABEL, REPORT_STATUS_TONE, REPORT_TYPE_LABEL, reportTitle } from '../../lib/reports';
import ArchiveLink from '../../components/ui/ArchiveLink';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const routeFor = (type) => ({ cbydp: 'cbydp', annual_budget: 'annual-budget', utilization: 'utilization', accomplishment_report: 'accomplishment-report' }[type] || 'abyip');
// Financial reports (stored type 'accomplishment') were replaced by the Annual Budget document.
// Ones saved before stay listed for the record and can be deleted, but no longer open.
const RETIRED = ['accomplishment'];

// The SK's official documents, with who prepares each (the same rule as report assignments)
const KINDS = [
  { type: 'annual_budget', to: 'annual-budget', title: 'Annual Budget', by: 'SK Treasurer', text: 'The year’s budget on the official form, to sign and submit.' },
  { type: 'utilization', to: 'utilization', title: 'Fund Utilization Report', by: 'SK Treasurer', text: 'What was received and spent, program by program. For the MYDO.' },
  { type: 'abyip', to: 'abyip', title: 'ABYIP', by: 'SK Treasurer', text: 'Annual Barangay Youth Investment Program, made from this year’s programs.' },
  { type: 'cbydp', to: 'cbydp', title: 'CBYDP', by: 'SK Treasurer', text: 'Comprehensive Barangay Youth Development Plan, for three years.' },
  { type: 'accomplishment_report', to: 'accomplishment-report', title: 'Accomplishment Report', by: 'SK Secretary', text: 'What the SK carried out: each activity, when and where, who attended and what was spent.' },
];
const YEAR = new Date().getFullYear();
// The SK Secretary's only report is the Accomplishment Report; the Treasurer prepares the rest (team, 2026-11-30)
const SECRETARY_SEES = ['accomplishment_report'];

export default function ReportsHub() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const canDelete = isHead(user?.role); // the API only lets the Chairperson delete reports
  const loc = useLocation();
  const base = loc.pathname.startsWith('/admin') ? '/admin' : '/sk';
  const [del, setDel] = useState(null);
  const secretary = user?.role === ROLES.SECRETARY;
  const kinds = secretary ? KINDS.filter((k) => SECRETARY_SEES.includes(k.type)) : KINDS;

  const { data: reports = [], isLoading } = useQuery({
    queryKey: ['reports'],
    queryFn: async () => (await api.get('/finance/reports')).data.reports || [],
    select: (list) => (secretary ? list.filter((r) => SECRETARY_SEES.includes(r.type)) : list),
  });
  const delM = useMutation({
    mutationFn: (id) => api.delete(`/finance/reports/${id}`),
    onSuccess: () => { toast.success('Report moved to the Archive.'); setDel(null); qc.invalidateQueries({ queryKey: ['reports'] }); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not delete the report.'),
  });

  return (
    <>
      <PageHeader title="Plans & Reports" description="Make the SK’s official documents from your records, then print or download them." actions={<ArchiveLink tab="reports" />} />

      <section aria-labelledby="forms-title" className="card overflow-hidden">
        <h2 id="forms-title" className="border-b border-border px-5 py-3 text-base font-bold text-fg">Official documents, FY {YEAR}</h2>
        <ul className="divide-y divide-border">
          {kinds.map((k) => {
            // the newest saved copy for this year tells where the document stands
            const latest = reports.filter((r) => r.type === k.type && Number(r.fiscalYear) === YEAR)
              .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))[0];
            return (
              <li key={k.to} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="font-semibold text-fg">{k.title}</p>
                  <p className="text-sm text-muted">{k.text}</p>
                  <p className="mt-0.5 text-xs text-subtle">Prepared by the {k.by}</p>
                </div>
                <span className="w-28 text-sm">
                  {isLoading ? null : latest
                    ? <Badge variant={REPORT_STATUS_TONE[latest.status] || 'default'}>{REPORT_STATUS_LABEL[latest.status] || latest.status}</Badge>
                    : <span className="text-subtle">Not started</span>}
                </span>
                <Link to={latest ? `${base}/reports/${k.to}?id=${latest._id}` : `${base}/reports/${k.to}`}
                  className="inline-flex min-h-[40px] items-center rounded-lg border border-border px-4 text-sm font-semibold text-primary transition-colors hover:border-primary/40 hover:bg-primary/5">
                  {latest ? 'Open' : 'Prepare'}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <ReportTasks head={isHead(user?.role)} userId={user?._id} />

      <section className="mt-8" aria-labelledby="saved-reports">
        <h2 id="saved-reports" className="mb-3 text-lg font-bold text-fg">Saved reports</h2>
        {isLoading ? <div className="flex justify-center py-12" role="status"><Spinner className="h-6 w-6 text-primary" /><span className="sr-only">Loading…</span></div>
          : reports.length === 0 ? <EmptyState icon={ScrollText} title="No saved reports yet" description="Saved and finalized documents are listed here." />
          : (
            <Table label="Saved reports" stack>
              <THead><TR>
                <TH>Report</TH><TH>Status</TH><TH>Prepared by</TH><TH>Last updated</TH>
                <TH className="text-right"><span className="sr-only">Actions</span></TH>
              </TR></THead>
              <TBody>
                {reports.map((r) => (
                  <TR key={r._id}>
                    <TD label="Report">
                      {RETIRED.includes(r.type)
                        ? <span className="font-semibold text-fg">{reportTitle(r)}</span>
                        : <Link to={`${base}/reports/${routeFor(r.type)}?id=${r._id}`} className="font-semibold text-fg hover:text-primary hover:underline">{reportTitle(r)}</Link>}
                      <span className="block text-xs text-subtle">{REPORT_TYPE_LABEL[r.type] || r.type}{RETIRED.includes(r.type) && ' · no longer used, replaced by the Annual Budget'}</span>
                    </TD>
                    <TD label="Status"><Badge variant={REPORT_STATUS_TONE[r.status] || 'default'}>{REPORT_STATUS_LABEL[r.status] || r.status}</Badge></TD>
                    <TD label="Prepared by" className="text-muted">{r.generatedBy ? <>{r.generatedBy.firstName} {r.generatedBy.lastName}<span className="block text-xs text-subtle">{roleLabel(r.generatedBy.role)}</span></> : '—'}</TD>
                    <TD label="Last updated" className="whitespace-nowrap text-muted">{fmt(r.updatedAt || r.createdAt)}{r.updatedBy?.firstName && <span className="block text-xs text-subtle">by {r.updatedBy.firstName} {r.updatedBy.lastName}</span>}</TD>
                    <TD className="text-right">
                      <div className="flex justify-end gap-1">
                        {!RETIRED.includes(r.type) && (
                          <Link to={`${base}/reports/${routeFor(r.type)}?id=${r._id}`}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-primary hover:bg-primary/5">
                            <FolderOpen aria-hidden="true" className="h-4 w-4" /> Open
                          </Link>
                        )}
                        {canDelete && <IconButton icon={Trash2} tone="danger" label={`Delete “${reportTitle(r)}”`} onClick={() => setDel(r)} />}
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
      </section>

      <Modal open={!!del} onClose={() => setDel(null)} title="Remove this report?"
        footer={<><Button variant="outline" onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" loading={delM.isPending} onClick={() => delM.mutate(del._id)}>Move to Archive</Button></>}>
        <p className="text-sm text-muted">“{reportTitle(del)}” ({REPORT_STATUS_LABEL[del?.status] || del?.status}) moves to the Archive. You can restore it from there.</p>
      </Modal>
    </>
  );
}
