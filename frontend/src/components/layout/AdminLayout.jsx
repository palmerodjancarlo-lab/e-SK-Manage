// src/components/layout/AdminLayout.jsx — e-SK Manage "Head Console" (SK Chairperson)
// Navigation for the Chairperson; the shell itself lives in AppShell.
// cspell:words Barangay Tawiran Marinduque kabataan kagawad
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard, Megaphone, CalendarDays, FolderKanban, Wallet, Gift,
  Users, UserPlus, ScrollText, Settings, FileText, PieChart, ClipboardCheck, LayoutTemplate, Archive, Landmark, HandHeart, BookOpen,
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

// Sections follow how the council works: plan & run programs → manage the money →
// serve the kabataan and officials → keep the system accountable.
const buildNav = ({ pendingVerification = 0, pendingExpenses = 0 } = {}) => [
  { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'programs', label: 'Programs & Events', items: [
    { to: '/admin/programs', label: 'Programs & Projects', icon: FolderKanban },
    { to: '/admin/meetings', label: 'Meetings & Events', icon: CalendarDays },
    { to: '/admin/attendance', label: 'Attendance', icon: ClipboardCheck },
    { to: '/admin/announcements', label: 'Announcements', icon: Megaphone },
  ] },
  { id: 'finance', label: 'Finance', items: [
    { to: '/admin/budget', label: 'Annual Budget', icon: PieChart },
    { to: '/admin/finance', label: 'Funds & Expenses', icon: Wallet, badge: pendingExpenses || undefined },
    { to: '/admin/donations', label: 'Donations', icon: HandHeart },
    { to: '/admin/registers', label: 'Fund utilization', icon: BookOpen },
    { to: '/admin/reports', label: 'Plans & Reports', icon: FileText },
  ] },
  { id: 'people', label: 'Kabataan & Officials', items: [
    { to: '/admin/users', label: 'Member Registry', icon: Users, badge: pendingVerification || undefined },
    { to: '/admin/create-sk', label: 'Add SK Officer', icon: UserPlus },
    { to: '/admin/council', label: 'SK Officials & Terms', icon: Landmark },
    { to: '/admin/rewards', label: 'Rewards & Points', icon: Gift },
  ] },
  { id: 'admin', label: 'Administration', items: [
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
