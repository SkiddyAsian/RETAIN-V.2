import { Navigate, Route, Routes } from "react-router";
import { Shell2 } from "./v2/Shell2";
import { HomePage } from "./v2/HomePage";
import { PayoutsPage } from "./v2/PayoutsPage";
import { ArenaPage } from "./v2/ArenaPage";
import { ProgressPage, TeamPage } from "./v2/ProgressPages";
import { AgencyHqPage } from "./v2/AgencyHqPage";
import { CoachPage } from "./v2/CoachPage";
import { MorePage } from "./v2/MorePage";
import { ProductionPage } from "./v2/ProductionPage";
import { LeaderboardPage as LeaderboardV2 } from "./v2/LeaderboardPage";
import { CustomizePage } from "./v2/CustomizePage";
import { RetentionDesk } from "./v2/RetentionDesk";
import { ChargebacksPage } from "./v2/ChargebacksPage";
import { LoaPortalPage } from "./v2/LoaPortalPage";
import { CommissionSchedulePage } from "./v2/CommissionSchedulePage";
import { MusicPage } from "./v2/MusicPage";
import { AlertsPage } from "./pages/AlertsPage";
import { AdminInvitesPage } from "./pages/admin/InvitesPage";
import { AdminConfigPage } from "./pages/admin/ConfigPage";
import { AdminPlatformPage } from "./pages/admin/PlatformPage";
import { AccountDetailPage, AdminAccessPage, AdminAccountsPage, AdminAuditPage, AdminManagersPage, AdminOverviewPage } from "./pages/admin/pages";
import { LoginPage, SignupPage, TeamSignInPage, VerifyEmailPage } from "./pages/AuthPages";
import { BrandingPage } from "./pages/BrandingPage";
import { BookDeskPage } from "./pages/BookDeskPage";
import { BookPage } from "./pages/BookPage";
import { DocumentsPage } from "./pages/DocumentsPage";
import { FollowUpsPage } from "./pages/FollowUpsPage";
import { CarriersPage } from "./pages/CarriersPage";
import { ImportPage } from "./pages/ImportPage";
import { JoinPage } from "./pages/JoinPage";
import { MessagesPage } from "./pages/MessagesPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { AgencyPage } from "./pages/AgencyPage";
import { PipelinePage } from "./pages/PipelinePage";
import { CrmPage, LeaderboardPage, LicensingPage, WorksheetPage } from "./pages/WorkspacePages";
import { RetentionPage, TrackerRoute } from "./pages/PortalPages";
import { SettingsPage } from "./pages/SettingsPage";
import { AccountPage } from "./pages/AccountPage";
import { VaDeskPage } from "./v2/VaDeskPage";
import { VaPortalPage } from "./v2/VaPortalPage";

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/t/:slug" element={<TeamSignInPage />} />
      <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
      <Route path="/join/:token" element={<JoinPage />} />
      <Route path="/va" element={<VaPortalPage />} />
      <Route element={<Shell2 />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/payouts" element={<PayoutsPage />} />
        <Route path="/loa" element={<LoaPortalPage view="home" />} />
        <Route path="/loa/agents" element={<LoaPortalPage view="agents" />} />
        <Route path="/loa/pipeline" element={<LoaPortalPage view="pipeline" />} />
        <Route path="/loa/commissions" element={<LoaPortalPage view="commissions" />} />
        <Route path="/loa/rates" element={<LoaPortalPage view="rates" />} />
        <Route path="/arena" element={<ArenaPage />} />
        <Route path="/coach" element={<CoachPage />} />
        <Route path="/production" element={<ProductionPage />} />
        <Route path="/commission-schedule" element={<CommissionSchedulePage />} />
        <Route path="/music" element={<MusicPage />} />
        <Route path="/production/:id" element={<ProductionPage />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/progress/:id" element={<ProgressPage />} />
        <Route path="/team" element={<TeamPage />} />
        <Route path="/more" element={<MorePage />} />
        <Route path="/tracker" element={<TrackerRoute />} />
        <Route path="/book" element={<BookDeskPage />} />
        <Route path="/agency" element={<AgencyHqPage />} />
        <Route path="/hq" element={<AgencyPage />} />
        <Route path="/pipeline" element={<PipelinePage />} />
        <Route path="/crm" element={<CrmPage />} />
        <Route path="/leaderboard" element={<LeaderboardV2 />} />
        <Route path="/leaderboard/classic" element={<LeaderboardPage />} />
        <Route path="/customize" element={<CustomizePage />} />
        <Route path="/chargebacks" element={<ChargebacksPage />} />
        <Route path="/retention" element={<RetentionDesk />} />
        <Route path="/va-desk" element={<VaDeskPage />} />
        <Route path="/retention/overview" element={<RetentionPage />} />
        <Route path="/licensing" element={<LicensingPage />} />
        <Route path="/worksheet" element={<WorksheetPage />} />
        <Route path="/at-risk" element={<BookPage view="at-risk" />} />
        <Route path="/pending" element={<BookPage view="pending" />} />
        <Route path="/follow-ups" element={<FollowUpsPage />} />
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/carriers" element={<CarriersPage />} />
        <Route path="/documents" element={<DocumentsPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/billing" element={<Navigate to="/" replace />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/admin/pipeline" element={<AdminPlatformPage />} />
        <Route path="/admin/configuration" element={<AdminConfigPage />} />
        <Route path="/branding" element={<BrandingPage />} />
        <Route path="/admin" element={<Navigate to="/admin/overview" replace />} />
        <Route path="/admin/overview" element={<AdminOverviewPage />} />
        <Route path="/admin/accounts" element={<AdminAccountsPage />} />
        <Route path="/admin/accounts/:accountId" element={<AccountDetailPage />} />
        <Route path="/admin/subscriptions" element={<Navigate to="/admin/overview" replace />} />
        <Route path="/admin/access" element={<AdminAccessPage />} />
        <Route path="/admin/managers" element={<AdminManagersPage />} />
        <Route path="/admin/audit" element={<AdminAuditPage />} />
        <Route path="/admin/invites" element={<AdminInvitesPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
