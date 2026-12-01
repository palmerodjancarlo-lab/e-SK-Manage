// src/components/layout/KabataanLayout.jsx — member portal
// Navigation for kabataan; the shell itself lives in AppShell. On phones the
// main destinations sit in a bottom tab bar and the rest in a "More" sheet.
import { Outlet, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Home, Calendar, Award, Wallet, User, Landmark, Star, FolderKanban, Shirt } from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../context/auth-store';
import AppShell from './AppShell';
import NotificationBell from './NotificationBell';

const NAV = [
  // what the SK does and spends comes first (the system is about projects, money and transparency)
  { to: '/kabataan', label: 'Home', icon: Home, end: true },
  { to: '/kabataan/programs', label: 'Programs', icon: FolderKanban },
  { to: '/kabataan/budget', label: 'Budget', icon: Wallet },
  { to: '/kabataan/events', label: 'Events', icon: Calendar },
  { to: '/kabataan/rewards', label: 'Points & Rewards', icon: Award, short: 'Points' },
  { to: '/kabataan/avatar', label: 'My Avatar', icon: Shirt },
  { to: '/kabataan/sk', label: 'Our SK Officials', icon: Landmark },
  { to: '/kabataan/profile', label: 'Profile', icon: User },
];

// Bottom bar on phones: four primary destinations + "More"
const TABS = NAV.slice(0, 4);

function PointsChip() {
  const { data } = useQuery({ queryKey: ['my-points'], queryFn: async () => (await api.get('/points/my')).data });
  // the points still in hand (earned, less what was spent on rewards), not the year's total
  const left = data?.redeemable ?? 0;
  return (
    <Link to="/kabataan/rewards?tab=rewards" className="inline-flex items-center gap-1.5 rounded-full bg-gold px-3 py-1.5 text-sm font-bold text-gold-fg transition hover:brightness-95"
      title={`You have ${left} points left to spend on rewards${data?.total != null ? ` (${data.total} earned in ${data.year})` : ''}`}>
      <Star aria-hidden="true" className="h-4 w-4 fill-current" /> {left}
      <span className="text-xs font-semibold">left</span>
      <span className="sr-only">points you can spend</span>
    </Link>
  );
}

export default function KabataanLayout() {
  const { user, logout } = useAuth();
  return (
    <AppShell
      nav={NAV}
      subtitle="Kabataan ng Tawiran"
      user={{ name: `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Kabataan', photo: user?.photo }}
      roleLabel="Kabataan member"
      onLogout={logout}
      accountTo="/kabataan/profile"
      skin="light"
      mobileTabs={TABS}
      topbar={<><PointsChip /><NotificationBell /></>}
    >
      <Outlet />
    </AppShell>
  );
}
