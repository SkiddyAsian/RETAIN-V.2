import { isLostPipeline, type PipelineStatus } from "./pipeline";

/** Distinct carrier colors from the Carrier Mix reference, largest share first. */
export const CARRIER_COLORS = ["#D4AF37", "#14B8A6", "#8B5CF6", "#5EEAD4", "#C4B5FD", "#60A5FA", "#F59E0B", "#F472B6", "#34D399", "#FB7185"] as const;

export type BoardPolicy = {
  pipeline: PipelineStatus;
  carrier: string;
  product: string;
  annualPremium: number | null;
  daysInStatus: number;
  needsAttention: boolean;
};

export type CarrierShare = {
  carrier: string;
  premium: number;
  percent: number;
  color: string;
};

export type StageCard = {
  status: PipelineStatus;
  count: number;
  premium: number;
  chip: string | null;
  hint: string | null;
};

export type FlowState = "done" | "current" | "warn" | "fin" | "pending" | "off";

export type FlowStep = {
  label: "Submitted" | "Underwriting" | "Approved" | "Issue Paid";
  state: FlowState;
  note: string;
};

export type CheckItem = {
  id: string | null;
  title: string;
  detail: string;
  done: boolean;
};

const FLOW_LABELS = ["Submitted", "Underwriting", "Approved", "Issue Paid"] as const;

export function stageLabel(status: PipelineStatus): string {
  return status === "Issue Paid" ? "Issue paid" : status;
}

/** Policy pipeline scopes. Recruiting lives on Team, so Building is not a scope here. */
export function pipelineScopeLabels(showDownline: boolean): string[] {
  return showDownline ? ["My Policies", "My Downline"] : ["My Policies"];
}

/** Stage pills on the unified deal panel. Order is the on-screen order. */
export const STAGE_FILTERS: { status: PipelineStatus | ""; label: string }[] = [
  { status: "", label: "All" },
  { status: "Underwriting", label: stageLabel("Underwriting") },
  { status: "Approved", label: stageLabel("Approved") },
  { status: "Issue Paid", label: stageLabel("Issue Paid") },
  { status: "Cancelled", label: stageLabel("Cancelled") },
  { status: "Surrendered", label: stageLabel("Surrendered") },
];

/** "4 deals" when the list is unfiltered, otherwise "Showing 2 of 5". */
export function dealCountLabel(shown: number, total: number): string {
  if (shown === total) return `${total} ${total === 1 ? "deal" : "deals"}`;
  return `Showing ${shown} of ${total}`;
}

/**
 * The first visible deal is expanded until the agent picks another one.
 * A deal that is still in the visible list stays open across search and stage filters.
 */
export function expandedDealId(visibleIds: readonly string[], currentId: string): string {
  if (currentId && visibleIds.includes(currentId)) return currentId;
  return visibleIds[0] ?? "";
}

/** Open the clicked deal, or collapse it when that row is already open. */
export function toggleDeal(currentId: string, dealId: string): string {
  return currentId === dealId ? "" : dealId;
}

/** Coverage is always described as life insurance, never supplemental. */
export function coverageLabel(product: string): string {
  const text = product.replace(/\bsupplemental\b/gi, "").replace(/\s+/g, " ").trim();
  if (!text) return "Life insurance";
  if (/life insurance/i.test(text)) return text;
  if (/\blife$/i.test(text)) return text.replace(/life$/i, "life insurance");
  if (/\blife\b/i.test(text)) return text;
  return `${text} life insurance`;
}

export function monthlyPremium(annual: number | null | undefined): number | null {
  if (annual == null || !Number.isFinite(annual) || annual <= 0) return null;
  return Math.round((annual / 12) * 100) / 100;
}

export function formatBoardMoney(value: number | null | undefined, empty = "$0"): string {
  if (value == null || !Number.isFinite(value)) return empty;
  const cents = Math.round(Math.abs(value) * 100) % 100 !== 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(value);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : "";
  return `${first}${last}`.toUpperCase();
}

export function dealNeedsAttention(policy: Pick<BoardPolicy, "pipeline" | "daysInStatus" | "needsAttention">): boolean {
  if (policy.pipeline === "Issue Paid" || isLostPipeline(policy.pipeline)) return false;
  return policy.needsAttention || policy.daysInStatus >= 14;
}

function premiumOf(value: number | null | undefined): number {
  return value != null && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Largest-remainder percents so a non-empty mix adds up to 100. */
function percentParts(weights: number[]): number[] {
  const total = weights.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return weights.map(() => 0);
  const exact = weights.map((value) => (value / total) * 100);
  const floors = exact.map((value) => Math.floor(value));
  let left = 100 - floors.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  const percents = [...floors];
  for (const item of order) {
    if (left <= 0) break;
    percents[item.index] = (percents[item.index] ?? 0) + 1;
    left -= 1;
  }
  return percents;
}

/**
 * Share of annual premium by carrier for the policies currently in scope.
 * Cancelled policies and missing premiums are left out of the bar.
 */
export function carrierMix(policies: BoardPolicy[]): { rows: CarrierShare[]; missing: number } {
  const totals = new Map<string, number>();
  let missing = 0;
  for (const policy of policies) {
    if (isLostPipeline(policy.pipeline)) continue;
    const premium = premiumOf(policy.annualPremium);
    if (!premium) {
      missing += 1;
      continue;
    }
    const carrier = policy.carrier.trim() || "Unknown carrier";
    totals.set(carrier, (totals.get(carrier) ?? 0) + premium);
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const percents = percentParts(ranked.map(([, premium]) => premium));
  const rows: CarrierShare[] = ranked.map(([carrier, premium], index) => ({
    carrier,
    premium: Math.round(premium * 100) / 100,
    percent: percents[index] ?? 0,
    color: CARRIER_COLORS[index % CARRIER_COLORS.length] ?? CARRIER_COLORS[0],
  }));
  if (rows.length <= 6) return { missing, rows };
  const head = rows.slice(0, 5);
  const tail = rows.slice(5);
  head.push({
    carrier: "Other",
    premium: Math.round(tail.reduce((sum, row) => sum + row.premium, 0) * 100) / 100,
    percent: tail.reduce((sum, row) => sum + row.percent, 0),
    color: "#6B7186",
  });
  return { missing, rows: head };
}

/**
 * Underwriting, Approved, Issue Paid, and Cancelled totals for the current scope.
 * Conversion chips use only deals that have already left the previous stage.
 */
export function stageCards(policies: BoardPolicy[]): StageCard[] {
  const bucket = (status: PipelineStatus) => policies.filter((policy) => policy.pipeline === status);
  const sum = (rows: BoardPolicy[]) => Math.round(rows.reduce((total, policy) => total + premiumOf(policy.annualPremium), 0) * 100) / 100;
  const underwriting = bucket("Underwriting");
  const approved = bucket("Approved");
  const issued = bucket("Issue Paid");
  const cancelled = bucket("Cancelled");
  const surrendered = bucket("Surrendered");
  const leftUnderwriting = approved.length + issued.length + cancelled.length + surrendered.length;
  const reachedApproved = approved.length + issued.length;
  return [
    {
      status: "Underwriting",
      count: underwriting.length,
      premium: sum(underwriting),
      chip: "Entry stage",
      hint: null,
    },
    {
      status: "Approved",
      count: approved.length,
      premium: sum(approved),
      chip: leftUnderwriting > 0 ? `${Math.round((reachedApproved / leftUnderwriting) * 100)}% conv` : null,
      hint: leftUnderwriting > 0 ? "Of deals that left underwriting, the share that reached approved or issue paid." : null,
    },
    {
      status: "Issue Paid",
      count: issued.length,
      premium: sum(issued),
      chip: reachedApproved > 0 ? `${Math.round((issued.length / reachedApproved) * 100)}% paid` : null,
      hint: reachedApproved > 0 ? "Of deals that reached approved, the share that is issue paid." : null,
    },
    {
      status: "Cancelled",
      count: cancelled.length,
      premium: sum(cancelled),
      chip: cancelled.length ? "Left the funnel" : null,
      hint: cancelled.length ? "Cancelled life insurance policies in this window." : null,
    },
    {
      status: "Surrendered",
      count: surrendered.length,
      premium: sum(surrendered),
      chip: surrendered.length ? "Left the funnel" : null,
      hint: surrendered.length ? "Surrendered life insurance policies in this window." : null,
    },
  ];
}

export function boardSummary(policies: BoardPolicy[]): { premium: number; deals: number; averageMonthly: number; issuePaid: number } {
  const active = policies.filter((policy) => !isLostPipeline(policy.pipeline));
  const counted = active.filter((policy) => premiumOf(policy.annualPremium) > 0);
  const premium = Math.round(counted.reduce((total, policy) => total + premiumOf(policy.annualPremium), 0) * 100) / 100;
  const issued = policies.filter((policy) => policy.pipeline === "Issue Paid");
  const issuePaid = Math.round(issued.reduce((total, policy) => total + premiumOf(policy.annualPremium), 0) * 100) / 100;
  const averageAnnual = counted.length ? premium / counted.length : 0;
  return {
    premium,
    deals: active.length,
    averageMonthly: Math.round((averageAnnual / 12) * 100) / 100,
    issuePaid,
  };
}

export function cashflowSteps(policy: Pick<BoardPolicy, "pipeline" | "daysInStatus" | "needsAttention">): FlowStep[] {
  const attention = dealNeedsAttention(policy);
  const dayNote = `${policy.daysInStatus} ${policy.daysInStatus === 1 ? "day" : "days"}`;
  if (isLostPipeline(policy.pipeline)) {
    return FLOW_LABELS.map((label, index) => ({
      label,
      state: index === 0 ? "done" : "off",
      note: index === 0 ? policy.pipeline : "",
    }));
  }
  const current = policy.pipeline === "Underwriting" ? 1 : policy.pipeline === "Approved" ? 2 : 3;
  return FLOW_LABELS.map((label, index) => {
    if (index < current) return { label, state: "done", note: "" };
    if (index > current) return { label, state: "pending", note: "" };
    if (policy.pipeline === "Issue Paid") {
      return { label, state: "fin", note: policy.daysInStatus === 0 ? "Today" : `${dayNote} ago` };
    }
    return { label, state: attention ? "warn" : "current", note: attention ? `${dayNote}, needs attention` : dayNote };
  });
}

function taskDetail(title: string, carrier: string): string {
  const name = carrier || "the carrier";
  if (/welcome/i.test(title)) return "Verify the client received the life insurance policy and welcome packet.";
  if (/issue paid/i.test(title)) return `Mark the life insurance policy issue paid when ${name} releases it.`;
  if (/approved/i.test(title)) return `Once ${name} releases the decision.`;
  if (/cancel/i.test(title)) return "Confirm the old policy is canceled only after the new life insurance policy is in force.";
  return "Complete this step before the deal moves on.";
}

/** Real follow-up tasks win. Otherwise the four steps follow the policy's actual stage. */
export function checklistFor(
  policy: Pick<BoardPolicy, "pipeline" | "carrier"> & { carrier: string },
  tasks: { id: string; title: string; done: boolean }[],
): CheckItem[] {
  if (tasks.length) {
    return tasks.map((task) => ({
      id: task.id,
      title: task.title,
      detail: taskDetail(task.title, policy.carrier),
      done: task.done,
    }));
  }
  const carrier = policy.carrier || "the carrier";
  const approved = policy.pipeline === "Approved" || policy.pipeline === "Issue Paid";
  const paid = policy.pipeline === "Issue Paid";
  const cancelled = isLostPipeline(policy.pipeline);
  return [
    {
      id: null,
      title: "Confirm MIB/Rx check",
      detail: cancelled ? "This life insurance policy was cancelled before the carrier finished review." : approved ? "Carrier finished the record check." : "Carrier has the application and is reviewing records.",
      done: approved,
    },
    {
      id: null,
      title: "Call client to verify draft date",
      detail: "Confirm the bank draft date matches the application.",
      done: approved,
    },
    {
      id: null,
      title: "Mark approved",
      detail: approved ? `${carrier} released the decision.` : `Once ${carrier} releases the decision.`,
      done: approved,
    },
    {
      id: null,
      title: "Confirm welcome packet",
      detail: "Verify the client received the life insurance policy and welcome packet.",
      done: paid,
    },
  ];
}

export function coachTip(policy: { clientName: string; carrier: string; pipeline: PipelineStatus; daysInStatus: number; needsAttention: boolean }): string {
  const name = policy.clientName.trim().split(/\s+/)[0] || "This client";
  const carrier = policy.carrier.trim() || "the carrier";
  if (isLostPipeline(policy.pipeline)) {
    return `${name}'s life insurance policy was ${policy.pipeline === "Surrendered" ? "surrendered" : "cancelled"}. Review what happened before writing a replacement, and do not treat the coverage as in force.`;
  }
  if (policy.pipeline === "Issue Paid") {
    return `${name} is issue paid with ${carrier}. Confirm the welcome packet arrived and the draft date matches the application.`;
  }
  if (policy.pipeline === "Approved") {
    if (dealNeedsAttention(policy)) {
      return `${name} has been approved for ${policy.daysInStatus} days at ${carrier}. Call the carrier if the advance has not posted, then mark the life insurance policy issue paid once the money is released.`;
    }
    return `${name} is approved with ${carrier}. Mark issue paid when the carrier releases the advance, and confirm the client received the life insurance policy.`;
  }
  if (dealNeedsAttention(policy)) {
    return `${policy.daysInStatus} days on a ${carrier} hold is longer than usual. Call the carrier's new business line today and ask whether an APS or Rx follow-up is open. Then call ${name} to confirm the draft date and keep the life insurance policy from canceling.`;
  }
  return `${name} is in underwriting with ${carrier}. Confirm the MIB and Rx check, then verify the draft date so this life insurance policy can move to approved.`;
}
