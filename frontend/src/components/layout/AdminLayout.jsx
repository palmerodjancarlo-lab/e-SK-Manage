// src/components/layout/AdminLayout.jsx — e-SK Manage "Head Console" (SK Chairperson)
// Navigation for the Chairperson; the shell itself lives in AppShell.
// cspell:words Barangay Tawiran Marinduque kabataan kagawad
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard, Megaphone, CalendarDays, FolderKanban, Wallet, Gift,
  Users, UserPlus, ScrollText, Settings, FileText, PieChart, ClipboardCheck, LayoutTemplate, Archive, Landmark, HandHeart, BookOpen, Eye, Wrench,
} from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../context/auth-store';
import AppShell from './AppShell';
import NotificationBell from './NotificationBell';
import { SYSADMIN_PAGES, isSysadmin } from '../../lib/roles';
import { useMoneyTodo } from '../../lib/moneyTodo';

const ROLE_LABEL = { admin: 'Head / Chairperson', sk_chairperson: 'SK Chairperson', system_admin: 'Technical administrator' };

// The technical administrator's menu: accounts, terms and the audit trail; no SK work or money
const SYSADMIN_NAV = [
  { id: 'people', label: 'Accounts & Terms', items: [
    { to: '/admin/council', label: 'SK Officials & Terms', icon: Landmark },
    { to: '/admin/users', label: 'Member Registry', icon: Users },
    { to: '/admin/create-sk', label: 'Add SK Officer', icon: UserPlus },
  ] },
  { id: 'admin', label: 'Administration', items: [
    { to: '/admin/logs', label: 'Audit Logs', icon: ScrollText },
  ] },
];

// The menu follows what the system is for (team, 2026-12-01), in the order the work happens:
// Project Management → Financial Management → Reports → Transparency, then the supporting work
// (events and participation), the people, and administration.
const buildNav = ({ pendingVerification = 0, pendingExpenses = 0 } = {}) => [
  { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'projects', label: 'Project Management', items: [
    { to: '/admin/programs', label: 'Programs & Projects', icon: FolderKanban },
  ] },
  { id: 'finance', label: 'Financial Management', items: [
    { to: '/admin/budget', label: 'Annual Budget', icon: PieChart },
    { to: '/admin/finance', label: 'Funds & Expenses', icon: Wallet, badge: pendingExpenses || undefined },
    { to: '/admin/donations', label: 'Donations', icon: HandHeart },
    { to: '/admin/registers', label: 'Fund utilization', icon: BookOpen },
  ] },
  { id: 'reports', label: 'Reports', items: [
    { to: '/admin/reports', label: 'Plans & Reports', icon: FileText },
  ] },
  { id: 'transparency', label: 'Transparency', items: [
    { to: '/admin/transparency', label: 'What members see', icon: Eye },
  ] },
  { id: 'events', label: 'Events & Participation', items: [
    { to: '/admin/meetings', label: 'Meetings & Events', icon: CalendarDays },
    { to: '/admin/attendance', label: 'Attendance', icon: ClipboardCheck },
    { to: '/admin/announcements', label: 'Announcements', icon: Megaphone },
    { to: '/admin/rewards', label: 'Rewards & Points', icon: Gift },
  ] },
  { id: 'people', label: 'Kabataan & Officials', items: [
    { to: '/admin/users', label: 'Member Registry', icon: Users, badge: pendingVerification || undefined },
    { to: '/admin/create-sk', label: 'Add SK Officer', icon: UserPlus },
    { to: '/admin/council', label: 'SK Officials & Terms', icon: Landmark },
  ] },
  { id: 'admin', label: 'Administration', items: [
    { to: '/admin/maintenance', label: 'Maintenance', icon: Wrench }, // the SK's lists, committees, system check
    { to: '/admin/landing', label: 'Landing Page', icon: LayoutTemplate },
    { to: '/admin/archive', label: 'Archive', icon: Archive },
    { to: '/admin/logs', label: 'Audit Logs', icon: ScrollText },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
  ] },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const doLogout = () => { logout?.(); navigate('/login'); };
  const tech = isSysadmin(user?.role);

  // Work waiting for the Chairperson, shown as badges in the menu
  const sys = useQuery({ queryKey: ['system-info'], queryFn: async () => (await api.get('/settings/system')).data, refetchInterval: 60000, retry: false, enabled: !tech });
  // money waiting for the Chairperson himself: others' expenses to approve and funds to verify (two-person control)
  const todo = useMoneyTodo(!tech); // not for the technical administrator (no money access)
  const nav = tech ? SYSADMIN_NAV : buildNav({
    pendingVerification: sys.data?.counts?.pendingVerification,
    pendingExpenses: (todo.data?.expensesToApprove || 0) + (todo.data?.fundsToVerify || 0),
  });

  // The technical administrator opens only the account pages (the server refuses the rest anyway)
  if (tech && !SYSADMIN_PAGES.includes(pathname.split('/')[2] || '')) return <Navigate to="/admin/council" replace />;

  return (
    <AppShell
      nav={nav}
      subtitle={tech ? 'Technical administration' : 'Head Console'}
      user={{ name: `${user?.firstName || ''} ${user?.lastName || ''}`.trim(), photo: user?.photo }}
      roleLabel={ROLE_LABEL[user?.role] || 'Administrator'}
      onLogout={doLogout}
      accountTo="/admin/settings"
      topbar={<NotificationBell />}
    >
      <Outlet />
    </AppShell>
  );
}
