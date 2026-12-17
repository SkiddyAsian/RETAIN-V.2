export const VA_CATEGORIES = [
  "Surrender Policy",
  "Send Policy Packet",
  "Forms & Paperwork",
  "Claims Support",
  "Billing / Draft Fix",
  "Other",
] as const;

export const VA_PRIORITIES = ["Low", "Normal", "High", "Urgent"] as const;
export const VA_STATUSES = ["Open", "In Progress", "Waiting on Agent", "Completed", "Cancelled"] as const;
export const VA_AGENT_ACTIONS = ["reopen", "cancel", "complete"] as const;
export const VA_PORTAL_ACTIONS = ["start", "waiting", "complete"] as const;

export type VaCategory = (typeof VA_CATEGORIES)[number];
export type VaPriority = (typeof VA_PRIORITIES)[number];
export type VaStatus = (typeof VA_STATUSES)[number];
export type VaAgentAction = (typeof VA_AGENT_ACTIONS)[number];
export type VaPortalAction = (typeof VA_PORTAL_ACTIONS)[number];

export function isVaCategory(value: string): value is VaCategory {
  return (VA_CATEGORIES as readonly string[]).includes(value);
}

export function isVaPriority(value: string): value is VaPriority {
  return (VA_PRIORITIES as readonly string[]).includes(value);
}

export function isVaStatus(value: string): value is VaStatus {
  return (VA_STATUSES as readonly string[]).includes(value);
}

export function isVaAgentAction(value: string): value is VaAgentAction {
  return (VA_AGENT_ACTIONS as readonly string[]).includes(value);
}

export function isVaPortalAction(value: string): value is VaPortalAction {
  return (VA_PORTAL_ACTIONS as readonly string[]).includes(value);
}

export function statusForAgentAction(action: VaAgentAction): VaStatus {
  if (action === "reopen") return "Open";
  if (action === "cancel") return "Cancelled";
  return "Completed";
}

export function statusForPortalAction(action: VaPortalAction): VaStatus {
  if (action === "start") return "In Progress";
  if (action === "waiting") return "Waiting on Agent";
  return "Completed";
}
