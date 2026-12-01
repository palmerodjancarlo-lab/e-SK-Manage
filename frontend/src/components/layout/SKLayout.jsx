// src/components/layout/SKLayout.jsx — e-SK Manage "SK Console"
// Role-based navigation for SK officers; the shell itself lives in AppShell.
// Each page is listed only for the roles the API lets use it (see backend/routes).
// cspell:words Barangay Tawiran Marinduque kabataan kagawad
import { Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Megaphone, CalendarDays, Wallet, FolderKanban, Gift, Users, FileText, Settings, ClipboardCheck, PieChart, Archive, HandHeart, BookOpen, Eye } from 'lucide-react';
import { useAuth } from '../../context/auth-store';
import { roleLabel, ROLES, HEAD_ROLES } from '../../lib/roles';
import NotificationBell from './NotificationBell';
import AppShell from './AppShell';

const CHAIR = HEAD_ROLES;
const ALL = [...CHAIR, ROLES.SECRETARY, ROLES.TREASURER, ROLES.KAGAWAD];

// The menu follows what the system is for (team, 2026-12-01): Project Management → Financial
// Management → Reports → Transparency, then events and participation, the kabataan, the account.
const SECTIONS = [
  { id: 'projects', label: 'Project Management', items: [
    { to: '/sk/programs', label: 'Programs & Projects', icon: FolderKanban, roles: ALL }, // anyone may be assigned to a PPA
  ] },
  { id: 'finance', label: 'Financial Management', items: [
    { to: '/sk/budget', label: 'Annual Budget', icon: PieChart, roles: ALL }, // Treasurer prepares it; others read it
    { to: '/sk/finance', label: 'Funds & Expenses', icon: Wallet, roles: ALL }, // view-only for secretary & kagawad
    { to: '/sk/donations', label: 'Donations', icon: HandHeart, roles: ALL }, // the Treasurer records; others view
    { to: '/sk/registers', label: 'Fund utilization', icon: BookOpen, roles: ALL }, // the year's expenses and donations, read-only
  ] },
  { id: 'reports', label: 'Reports', items: [
    { to: '/sk/reports', label: 'Plans & Reports', icon: FileText, roles: [...CHAIR, ROLES.TREASURER, ROLES.SECRETARY] }, // the Treasurer prepares the plans; the Secretary the Accomplishment Report
  ] },
  { id: 'transparency', label: 'Transparency', items: [
    { to: '/sk/transparency', label: 'What members see', icon: Eye, roles: ALL },
  ] },
  { id: 'events', label: 'Events & Participation', items: [
    { to: '/sk/meetings', label: 'Meetings & Events', icon: CalendarDays, roles: [...CHAIR, ROLES.SECRETARY, ROLES.KAGAWAD] }, // not the Treasurer
    { to: '/sk/attendance', label: 'Attendance', icon: ClipboardCheck, roles: ALL }, // every official sees the participation history (SRS M6 a); the Secretary keeps it
    { to: '/sk/announcements', label: 'Announcements', icon: Megaphone, roles: [...CHAIR, ROLES.SECRETARY, ROLES.KAGAWAD] },
    { to: '/sk/rewards', label: 'Rewards & Points', icon: Gift, roles: [ROLES.SECRETARY, ROLES.KAGAWAD] }, // + Chairperson (Head Console)
  ] },
  { id: 'people', label: 'Kabataan', items: [
    { to: '/sk/members', label: 'Member Registry', icon: Users, roles: [...CHAIR, ROLES.SECRETARY, ROLES.TREASURER] },
  ] },
  { id: 'account', label: 'Account', items: [
    { to: '/sk/archive', label: 'Archive', icon: Archive, roles: ALL }, // each sees only what they could remove
    { to: '/sk/settings', label: 'Settings', icon: Settings, roles: ALL },
  ] },
];

function navFor(role) {
  const r = ALL.includes(role) ? role : ROLES.KAGAWAD;
  return [
    { to: '/sk', label: 'Dashboard', icon: LayoutDashboard, end: true },
    ...SECTIONS
      .map((s) => ({ ...s, items: s.items.filter((i) => i.roles.includes(r)) }))
      .filter((s) => s.items.length),
  ];
}

export default function SKLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const doLogout = () => { logout?.(); navigate('/login'); };

  return (
    <AppShell
      nav={navFor(user?.role)}
      subtitle="SK Console"
      user={{ name: `${user?.firstName || ''} ${user?.lastName || ''}`.trim(), photo: user?.photo }}
      roleLabel={roleLabel(user?.role)}
      onLogout={doLogout}
      accountTo="/sk/settings"
      topbar={<NotificationBell />}
    >
      <Outlet />
    </AppShell>
  );
}
