import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/auth-store';
import { CONSOLE_ROLES, OFFICER_ROLES, ROLES, homePath } from './lib/roles';
import FullScreenLoader from './components/layout/FullScreenLoader';
import PublicOnly from './components/routing/PublicOnly';
import ProtectedRoute from './components/routing/ProtectedRoute';
import Landing from './pages/Landing';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import VerifyEmail from './pages/auth/VerifyEmail';
import ForgotPassword from './pages/auth/ForgotPassword';

// Head Console
import AdminLayout from './components/layout/AdminLayout';
import AdminDashboard from './pages/admin/Dashboard';
import LandingEditor from './pages/admin/LandingEditor';
import AdminAnnouncements from './pages/admin/Announcements';
import AdminMeetings from './pages/admin/Meetings';
import AdminPrograms from './pages/admin/Programs';
import ProgramPage from './pages/shared/ProgramPage';
import ProjectPage from './pages/shared/ProjectPage';
import AdminFinance from './pages/admin/Finance';
import Donations from './pages/shared/Donations';
import Registers from './pages/shared/Registers';
import AdminRewards from './pages/admin/Rewards';
import AdminMembers from './pages/admin/Members';
import CreateSK from './pages/admin/CreateSK';
import AdminAudit from './pages/admin/Audit';
import Archive from './pages/shared/Archive';
import Suggestions from './pages/shared/Suggestions';
import AdminCouncil from './pages/admin/Council';
import AvatarBadges from './pages/kabataan/AvatarBadges';
import Permissions from './pages/shared/Permissions';
import UtilizationReport from './pages/sk/UtilizationReport';
import AdminSettings from './pages/admin/Settings';
import BudgetBreakdown from './pages/admin/BudgetBreakdown';

// SK Officers
import SKLayout from './components/layout/SKLayout';
import SKDashboard from './pages/sk/Dashboard';
import SKFinance from './pages/sk/Finance';
import SKMembers from './pages/sk/Members';
import SKPrograms from './pages/sk/Programs';
import SKRewards from './pages/sk/Rewards';
import SKAnnouncements from './pages/sk/Announcements';
import SKMeetings from './pages/sk/Meetings';
import AbyipReport from './pages/sk/AbyipReport';
import AnnualBudgetReport from './pages/sk/AnnualBudgetReport';
import CbydpReport from './pages/sk/CbydpReport';
import AccomplishmentReport from './pages/sk/AccomplishmentReport';
import Transparency from './pages/shared/Transparency';
import Maintenance from './pages/admin/Maintenance';
import ReportsHub from './pages/sk/ReportsHub';
import AttendanceSummary from './pages/shared/AttendanceSummary';
import SKSettings from './pages/sk/Settings';

// Kabataan
import KabataanLayout from './components/layout/KabataanLayout';
import KabHome from './pages/kabataan/Home';
import KabEvents from './pages/kabataan/Events';
import KabRewards from './pages/kabataan/Rewards';
import KabBudget from './pages/kabataan/Budget';
import KabSKBoard from './pages/kabataan/SKBoard';
import KabProfile from './pages/kabataan/Profile';
import KabPrograms from './pages/kabataan/Programs';
import KabProgramPage from './pages/kabataan/ProgramPage';
import KabProjectPage from './pages/kabataan/ProjectPage';

function RootRedirect() {
  const { user } = useAuth();
  return <Navigate to={user ? homePath(user.role) : '/login'} replace />;
}

export default function App() {
  const { loading } = useAuth();
  if (loading) return <FullScreenLoader />;

  return (
    <Routes>
      {/* Public */}
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
      <Route path="/register" element={<PublicOnly><Register /></PublicOnly>} />
      <Route path="/verify" element={<PublicOnly><VerifyEmail /></PublicOnly>} />
      <Route path="/forgot-password" element={<PublicOnly><ForgotPassword /></PublicOnly>} />

      {/* Head Console (chairperson / legacy admin; the technical administrator gets the account pages only, see AdminLayout) */}
      <Route path="/admin" element={<ProtectedRoute allow={CONSOLE_ROLES}><AdminLayout /></ProtectedRoute>}>
        <Route index element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="announcements" element={<AdminAnnouncements />} />
        <Route path="meetings" element={<AdminMeetings />} />
        <Route path="attendance" element={<AttendanceSummary />} />
        <Route path="programs" element={<AdminPrograms />} />
        <Route path="programs/:id" element={<ProgramPage />} />
        <Route path="programs/:id/projects/:projectId" element={<ProjectPage />} />
        <Route path="council" element={<AdminCouncil />} />
        <Route path="finance" element={<AdminFinance />} />
        <Route path="donations" element={<Donations />} />
        <Route path="registers" element={<Registers />} />
        <Route path="rewards" element={<AdminRewards />} />
        <Route path="users" element={<AdminMembers />} />
        <Route path="create-sk" element={<CreateSK />} />
        <Route path="logs" element={<AdminAudit />} />
        <Route path="archive" element={<Archive />} />
        <Route path="permissions" element={<Permissions />} />
        <Route path="suggestions" element={<Suggestions />} />
        <Route path="landing" element={<LandingEditor />} />
        <Route path="maintenance" element={<Maintenance />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="budget" element={<BudgetBreakdown />} />
        <Route path="reports" element={<ReportsHub />} />
        <Route path="reports/abyip" element={<AbyipReport />} />
        <Route path="reports/annual-budget" element={<AnnualBudgetReport />} />
        <Route path="reports/utilization" element={<UtilizationReport />} />
        <Route path="reports/cbydp" element={<CbydpReport />} />
        <Route path="reports/accomplishment-report" element={<AccomplishmentReport />} />
        <Route path="transparency" element={<Transparency />} />
        <Route path="transparency/programs" element={<Navigate to="/admin/transparency?tab=programs" replace />} />
        <Route path="transparency/programs/:id" element={<KabProgramPage />} />
        <Route path="transparency/programs/:id/projects/:projectId" element={<KabProjectPage />} />
        {/* The Financial report was replaced by the Annual Budget document */}
        <Route path="reports/financial" element={<Navigate to="/admin/reports/annual-budget" replace />} />
        <Route path="reports/accomplishment" element={<Navigate to="/admin/reports/annual-budget" replace />} />
      </Route>

      {/* SK Officers */}
      <Route path="/sk" element={<ProtectedRoute allow={OFFICER_ROLES}><SKLayout /></ProtectedRoute>}>
        <Route index element={<SKDashboard />} />
        {/* Each page opens only for the roles that have it in the menu (the server enforces the same) */}
        <Route path="announcements" element={<ProtectedRoute allow={[ROLES.SECRETARY, ROLES.KAGAWAD]}><SKAnnouncements /></ProtectedRoute>} />
        <Route path="meetings" element={<ProtectedRoute allow={[ROLES.SECRETARY, ROLES.KAGAWAD]}><SKMeetings /></ProtectedRoute>} />
        {/* the participation history: every SK official views it (SRS M6 a) */}
        <Route path="attendance" element={<AttendanceSummary />} />
        <Route path="finance" element={<SKFinance />} />
        <Route path="donations" element={<Donations />} />
        <Route path="registers" element={<Registers />} />
        <Route path="budget" element={<BudgetBreakdown />} />
        <Route path="programs" element={<SKPrograms />} />
        <Route path="programs/:id" element={<ProgramPage />} />
        <Route path="programs/:id/projects/:projectId" element={<ProjectPage />} />
        {/* Rewards & Points: SK Secretary and SK Members (the Chairperson has them in the Head Console) */}
        <Route path="rewards" element={<ProtectedRoute allow={[ROLES.SECRETARY, ROLES.KAGAWAD]}><SKRewards /></ProtectedRoute>} />
        <Route path="members" element={<ProtectedRoute allow={[ROLES.SECRETARY, ROLES.TREASURER]}><SKMembers /></ProtectedRoute>} />
        <Route path="reports" element={<ReportsHub />} />
        {/* The Treasurer prepares the Annual Budget, Fund Utilization, ABYIP and CBYDP; the Secretary the Accomplishment Report */}
        <Route path="reports/abyip" element={<ProtectedRoute allow={[ROLES.TREASURER, ROLES.KAGAWAD]}><AbyipReport /></ProtectedRoute>} />
        <Route path="reports/annual-budget" element={<ProtectedRoute allow={[ROLES.TREASURER, ROLES.KAGAWAD]}><AnnualBudgetReport /></ProtectedRoute>} />
        <Route path="reports/utilization" element={<ProtectedRoute allow={[ROLES.TREASURER, ROLES.KAGAWAD]}><UtilizationReport /></ProtectedRoute>} />
        <Route path="reports/cbydp" element={<ProtectedRoute allow={[ROLES.TREASURER, ROLES.KAGAWAD]}><CbydpReport /></ProtectedRoute>} />
        <Route path="reports/accomplishment-report" element={<AccomplishmentReport />} />
        <Route path="transparency" element={<Transparency />} />
        <Route path="transparency/programs" element={<Navigate to="/sk/transparency?tab=programs" replace />} />
        <Route path="transparency/programs/:id" element={<KabProgramPage />} />
        <Route path="transparency/programs/:id/projects/:projectId" element={<KabProjectPage />} />
        {/* The Financial report was replaced by the Annual Budget document */}
        <Route path="reports/financial" element={<Navigate to="/sk/reports/annual-budget" replace />} />
        <Route path="reports/accomplishment" element={<Navigate to="/sk/reports/annual-budget" replace />} />
        {/* Removed records; each type is limited to the roles that could remove it */}
        <Route path="archive" element={<Archive />} />
        <Route path="permissions" element={<Permissions />} />
        <Route path="suggestions" element={<Suggestions />} />
        <Route path="settings" element={<SKSettings />} />
      </Route>

      {/* Kabataan */}
      <Route path="/kabataan" element={<ProtectedRoute allow={[ROLES.KABATAAN]}><KabataanLayout /></ProtectedRoute>}>
        <Route index element={<KabHome />} />
        <Route path="events" element={<KabEvents />} />
        <Route path="programs" element={<KabPrograms />} />
        <Route path="programs/:id" element={<KabProgramPage />} />
        <Route path="programs/:id/projects/:projectId" element={<KabProjectPage />} />
        <Route path="rewards" element={<KabRewards />} />
        <Route path="avatar" element={<AvatarBadges />} />
        <Route path="budget" element={<KabBudget />} />
        <Route path="suggestions" element={<Suggestions />} />
        <Route path="sk" element={<KabSKBoard />} />
        <Route path="profile" element={<KabProfile />} />
        <Route path="leaderboard" element={<Navigate to="/kabataan/rewards" replace />} />
      </Route>

      <Route path="*" element={<RootRedirect />} />
    </Routes>
  );
}