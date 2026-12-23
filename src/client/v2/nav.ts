import { Award, Crown, BarChart3, Bell, BookOpen, Building2, ClipboardList, FileSpreadsheet, FileText, GitBranch, Grid2x2, Home, LayoutDashboard, LifeBuoy, LineChart, Library, Mail, MessageSquare, Music, Palette, Percent, RotateCcw, ScrollText, Settings, Shield, ShieldAlert, SlidersHorizontal, Swords, TrendingUp, Trophy, Upload, UserCog, Users, CalendarClock, type LucideIcon } from "lucide-react";
import type { NavId } from "../../domain/prefs";

export type NavItem = { id: NavId; to: string; label: string; icon: LucideIcon; end?: boolean };

export const NAV_META: Record<NavId, NavItem> = {
  home: { id: "home", to: "/", label: "Home", icon: Home, end: true },
  agency: { id: "agency", to: "/agency", label: "Agency HQ", icon: Crown },
  production: { id: "production", to: "/production", label: "Production", icon: TrendingUp, end: true },
  schedule: { id: "schedule", to: "/commission-schedule", label: "Schedule", icon: Percent },
  music: { id: "music", to: "/music", label: "Music", icon: Music },
  pipeline: { id: "pipeline", to: "/pipeline", label: "Pipeline", icon: GitBranch, end: true },
  leaderboard: { id: "leaderboard", to: "/leaderboard", label: "Leaderboard", icon: Trophy, end: true },
  payouts: { id: "payouts", to: "/payouts", label: "Payouts", icon: CalendarClock },
  retention: { id: "retention", to: "/retention", label: "Retention", icon: Shield, end: true },
  va: { id: "va", to: "/va-desk", label: "VA Desk", icon: LifeBuoy },
  chargebacks: { id: "chargebacks", to: "/chargebacks", label: "Chargebacks", icon: RotateCcw },
  arena: { id: "arena", to: "/arena", label: "Arena", icon: Swords },
  progress: { id: "progress", to: "/progress", label: "My Progress", icon: LineChart, end: true },
  team: { id: "team", to: "/team", label: "Team", icon: Users },
  more: { id: "more", to: "/more", label: "More", icon: Grid2x2 },
};

export type MoreItem = { to: string; label: string; icon: LucideIcon; hint?: string };

/** Every page, grouped. Used by the More page and by the top bar "jump to" search. */
export function moreGroups(canManage: boolean, platformOwner: boolean): { title: string; items: MoreItem[] }[] {
  return [
    {
      title: "Sales",
      items: [
        { to: "/pipeline", label: "Pipeline", icon: GitBranch, hint: "Underwriting, approved, and issue paid" },
        { to: "/production", label: "Production", icon: TrendingUp, hint: "Total AP, average monthly premium, deals this month" },
        { to: "/commission-schedule", label: "Commission Schedule", icon: Percent, hint: "Carrier rates by contract level" },
        { to: "/music", label: "Music", icon: Music, hint: "Your Spotify playlist" },
        { to: "/book", label: "Book of business", icon: Library, hint: "Search, edit, and mark issue paid" },
        ...(canManage ? [{ to: "/leaderboard", label: "Leaderboard", icon: Trophy, hint: "Rank, podium, individual or team" }] : []),
        { to: "/tracker", label: "Tracker", icon: ClipboardList, hint: "Activity, expenses, and profit" },
        ...(canManage ? [{ to: "/agency", label: "Agency HQ", icon: Crown, hint: "Your month and your team, in plain words" }, { to: "/team", label: "Team", icon: Users, hint: "Hierarchy, pipeline board, and recruits" }] : []),
      ],
    },
    {
      title: "Retention",
      items: [
        { to: "/retention", label: "Retention", icon: Shield, hint: "Clients, status, and follow-ups" },
        { to: "/at-risk", label: "Lapses and at risk", icon: ShieldAlert, hint: "Failed drafts, lapsed, and grace ending" },
        { to: "/chargebacks", label: "Chargebacks", icon: RotateCcw, hint: "Log and total chargebacks" },
        { to: "/follow-ups", label: "Follow-up texts", icon: MessageSquare, hint: "Approve and send texts" },
        { to: "/pending", label: "Pending policies", icon: BarChart3, hint: "Pending and pending issuance" },
        { to: "/va-desk", label: "VA Desk", icon: LifeBuoy, hint: "Work orders for your virtual assistants" },
        { to: "/messages", label: "Messages", icon: Mail },
        { to: "/documents", label: "Documents", icon: FileText, hint: "Packets and surrender forms" },
        { to: "/alerts", label: "Alerts", icon: Bell },
      ],
    },
    {
      title: "Tools",
      items: [
        { to: "/carriers", label: "Carriers", icon: Building2, hint: "Levels and agent portals" },
        { to: "/licensing", label: "Licensing Center", icon: Award },
        { to: "/worksheet", label: "Client Worksheet", icon: FileSpreadsheet },
        { to: "/import", label: "Import CSV", icon: Upload },
        { to: "/coach", label: "Palace Coach", icon: LifeBuoy, hint: "Ask what to do next on a deal or a save" },
      ],
    },
    {
      title: "Account",
      items: [
        { to: "/customize", label: "Customize", icon: SlidersHorizontal, hint: "Theme, accent, widgets, custom fields" },
        { to: "/account", label: "My Account", icon: Settings },
        { to: "/settings", label: "Settings", icon: Settings },
        ...(canManage ? [{ to: "/branding", label: "Branding", icon: Palette }] : []),
      ],
    },
    {
      title: "Older views",
      items: [
        ...(canManage ? [{ to: "/leaderboard/classic", label: "Classic leaderboard", icon: Trophy, hint: "The earlier leaderboard layout" }] : []),
        { to: "/retention/overview", label: "Classic retention overview", icon: Shield, hint: "The earlier retention summary" },
        ...(canManage ? [{ to: "/hq", label: "Classic agency details", icon: LayoutDashboard, hint: "End of day, recruiting, full tables" }] : []),
      ],
    },
    ...(platformOwner
      ? [{
          title: "Owner",
          items: [
            { to: "/admin/overview", label: "Admin", icon: BookOpen },
            { to: "/admin/pipeline", label: "Platform pipeline", icon: GitBranch },
            { to: "/admin/configuration", label: "Configuration", icon: Settings },
            { to: "/admin/invites", label: "Invites", icon: Mail },
            { to: "/admin/accounts", label: "Account controls", icon: UserCog },
            { to: "/admin/managers", label: "Managers", icon: Users },
            { to: "/admin/audit", label: "Audit log", icon: ScrollText },
          ],
        }]
      : []),
  ];
}
