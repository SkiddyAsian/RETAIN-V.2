import { isAtRisk } from "../domain/book";
import { ensureOptOut } from "../domain/messaging";
import { buildSurrenderGuide } from "../domain/surrender";
import { firstName, formatDate, formatMoney } from "../domain/values";
import type { AgentRow } from "./repo";
import type { Sql } from "./sql";
import { coachSnapshot } from "./v2";

export type CoachStage = { tool: string; args: Record<string, unknown>; summary: string };
export type CoachReply = { body: string; staged: CoachStage[] };

type CoachPolicy = {
  id: string;
  client_name: string;
  phone: string;
  carrier: string;
  product: string;
  status: string;
  potential_lapse: number;
  pipeline_status: string;
  grace_end: string | null;
  paid_to_date: string | null;
  sms_consent: number;
  sms_opted_out: number;
  issue_paid_at: string | null;
  approved_at: string | null;
  prior_carrier: string;
  prior_policy_number: string;
  prior_insured: string;
  prior_owner: string;
  prior_face_amount: string;
  needs_cancel: number;
};

export const COACH_PROMPTS = [
  "Who is at risk of lapsing?",
  "Walk me through a surrender for my last replacement",
  "Send a policy packet to my newest issue paid client",
  "What am I getting paid and when?",
  "Am I on pace for my goals?",
  "What follow-ups are due today?",
];

const money = (value: number) => formatMoney(value).replace(/\.00$/, "");
const pct = (value: number | null) => (value == null ? "not enough data" : `${Math.round(value * 100)}%`);

export function detectIntent(text: string): string {
  const t = text.toLowerCase();
  if (/surrender|replac|old (policy|carrier|coverage)|prior (policy|carrier|coverage)|cancel (the|their|his|her) old/.test(t)) return "surrender";
  if (/packet|welcome|delivery|deliver|policy docs|documents?/.test(t)) return "packet";
  if (/commission|payout|pay ?day|get(ting)? paid|advance|backend|chargeback|earn|money/.test(t)) return "payouts";
  if (/goal|pace|on track|target|quota/.test(t)) return "goals";
  if (/at[- ]risk|retention|laps|save|reinstat|grace|missed payment|persist/.test(t)) return "retention";
  if (/xp|level|streak|badge|challenge|rank|leaderboard|points/.test(t)) return "game";
  if (/close rate|cpa|roi|placement|metric|stats|numbers|kpi|dials/.test(t)) return "metrics";
  if (/follow|task|to ?do|call list|today/.test(t)) return "followups";
  if (/text|sms|message|draft|write/.test(t)) return "text";
  return "help";
}

export function matchPolicy<T extends { client_name: string }>(text: string, policies: T[]): T | null {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9 ]/g, " ")} `;
  const full = policies.filter((policy) => t.includes(` ${policy.client_name.toLowerCase()} `));
  if (full.length) return full[0];
  const byFirst = policies.filter((policy) => {
    const first = policy.client_name.split(" ")[0]?.toLowerCase();
    return first && first.length > 2 && t.includes(` ${first} `);
  });
  return byFirst.length === 1 ? byFirst[0] : null;
}

export async function coachReply(sql: Sql, agent: AgentRow, text: string, now: string, today: string): Promise<CoachReply> {
  const policies = await sql.all<CoachPolicy>(
    `SELECT id, client_name, phone, carrier, product, status, potential_lapse, pipeline_status, grace_end, paid_to_date, sms_consent, sms_opted_out,
      issue_paid_at, approved_at, prior_carrier, prior_policy_number, prior_insured, prior_owner, prior_face_amount, needs_cancel
     FROM policies WHERE agent_id = ? ORDER BY COALESCE(issue_paid_at, approved_at, sold_date, created_at) DESC`,
    [agent.id],
  );
  const named = matchPolicy(text, policies);
  const clients = await sql.all<RetentionCoachClient>(
    "SELECT client_name, phone, carrier, monthly_premium, total_coverage, held_months, reason, notes, general_notes, status, follow_up_on FROM retention_clients WHERE agent_id = ?",
    [agent.id],
  );
  const desk = named ? null : matchPolicy(text, clients);
  if (desk) return retentionClient(agent, desk);
  const intent = detectIntent(text);
  if (intent === "surrender") return surrender(agent, named, policies);
  if (intent === "packet") return packet(agent, named, policies);
  if (intent === "payouts") return payouts(sql, agent, today, now);
  if (intent === "goals") return goals(sql, agent, today, now);
  if (intent === "retention") return retention(policies, today);
  if (intent === "game") return game(sql, agent, today, now);
  if (intent === "metrics") return metrics(sql, agent, today, now);
  if (intent === "followups") return followups(sql, agent, policies, today);
  if (intent === "text") return textDraft(agent, named, policies);
  return help(agent);
}

type RetentionCoachClient = {
  client_name: string;
  phone: string;
  carrier: string;
  monthly_premium: number | null;
  total_coverage: number | null;
  held_months: number | null;
  reason: string;
  notes: string;
  general_notes: string;
  status: string;
  follow_up_on: string | null;
};

function retentionClient(agent: AgentRow, client: RetentionCoachClient): CoachReply {
  const reason = (client.reason || "").toLowerCase();
  const play = /premium|price|afford|expens/.test(reason)
    ? ["Ask what monthly number feels right before you pitch anything.", "Offer a lower face amount or a different plan that fits that number.", "Remind them what the life insurance protects."]
    : /payment|draft|billing|bank|lapse/.test(reason)
      ? ["Confirm the draft date and the bank account that works for them.", "Fix it on the call with the carrier on the line if you can.", "Ask them to text you a confirmation once it clears."]
      : /cancel|surrender|replace/.test(reason)
        ? ["Listen first. Ask what changed for them.", "Offer to review the coverage and the cost together before anything is cancelled.", "If they still want out, walk the surrender with them step by step."]
        : ["Open with a check-in and ask what is on their mind.", "Restate what the coverage does for their family.", "Agree on one next step and a day to follow up."];
  const body = ensureOptOut(
    `Hi ${firstName(client.client_name) || "there"}, this is ${agent.name} at ${agent.agency_name || "our office"}. I wanted to check in about your ${client.carrier || ""} life insurance and make sure it still fits you. Do you have a few minutes to talk this week?`.replace("  ", " "),
  );
  const facts = [
    client.carrier ? `Carrier: ${client.carrier}` : "",
    client.monthly_premium != null ? `Monthly: ${formatMoney(client.monthly_premium)}` : "",
    client.total_coverage != null ? `Coverage: ${formatMoney(client.total_coverage)}` : "",
    client.held_months != null ? `Held for ${client.held_months} months` : "",
    client.reason ? `Reason for calling: ${client.reason}` : "",
    `Status: ${client.status}`,
  ].filter(Boolean);
  return {
    body: [`${client.client_name} on your retention desk.`, facts.join(". ") + ".", "", "Call plan:", ...play.map((line, index) => `${index + 1}. ${line}`), "", "Text you can use, copy it when you are ready:", body, "", client.phone ? "Nothing is sent from here. You decide when to call or text." : "No phone number on file yet. Add one on the Retention desk."].join("\n"),
    staged: [],
  };
}

function canText(policy: CoachPolicy): boolean {
  return Boolean(policy.phone) && !policy.sms_opted_out;
}

function retention(policies: CoachPolicy[], today: string): CoachReply {
  const risky = policies.filter((policy) => isAtRisk(policy.status, Boolean(policy.potential_lapse)));
  if (!risky.length) {
    return { body: "Nobody is at risk right now. Your book is clean. Keep logging paid-to dates so I can warn you early.", staged: [] };
  }
  const ranked = [...risky].sort((a, b) => (a.grace_end ?? "9999").localeCompare(b.grace_end ?? "9999"));
  const lines = [`You have ${risky.length} at-risk ${risky.length === 1 ? "policy" : "policies"}. Work them in this order:`, ""];
  ranked.slice(0, 6).forEach((policy, index) => {
    const grace = policy.grace_end ? (policy.grace_end < today ? `grace ended ${formatDate(policy.grace_end)}` : `grace ends ${formatDate(policy.grace_end)}`) : "no grace date on file";
    lines.push(`${index + 1}. ${policy.client_name}, ${policy.carrier}, ${policy.status}${policy.potential_lapse && policy.status === "Active" ? " (potential lapse)" : ""}, ${grace}.`);
  });
  lines.push(
    "",
    "Save play, step by step:",
    "1. Call first. A voice beats a text on a save.",
    "2. If no answer, send the drafted text below (tap Approve to save it as a draft, then Approve and send).",
    "3. Confirm the bank info or set a new draft date with the carrier.",
    "4. Lapsed already? Ask the carrier about a reinstatement form and whether a health statement is required.",
    "5. Log the result in notes so the morning check stays accurate.",
  );
  const staged = ranked
    .filter(canText)
    .slice(0, 3)
    .map((policy) => ({
      tool: "draft_follow_up",
      args: { policyId: policy.id, tone: policy.status === "Lapsed" ? "friendly" : "firm" },
      summary: `Save a ${policy.status === "Lapsed" ? "friendly" : "firm"} retention text draft for ${policy.client_name}. Nothing is sent until you use Approve and send.`,
    }));
  return { body: lines.join("\n"), staged };
}

function packetText(agent: AgentRow, policy: CoachPolicy): string {
  return ensureOptOut(
    `Hi ${firstName(policy.client_name) || "there"}, this is ${agent.name} at ${agent.agency_name || "our office"}. Your ${policy.carrier} life insurance policy is approved and your policy packet is on the way. When it arrives, text me back and we will review it together in 10 minutes.`,
  );
}

function packet(agent: AgentRow, named: CoachPolicy | null, policies: CoachPolicy[]): CoachReply {
  const target = named ?? policies.find((policy) => policy.pipeline_status === "Issue Paid" || policy.pipeline_status === "Approved") ?? null;
  const steps = [
    "Policy packet delivery, step by step:",
    "1. Confirm the policy is approved or issue paid in Deals.",
    "2. Upload the carrier packet PDF on the client's Documents tab.",
    "3. Send it with a secure 14 day link. The client never needs a login.",
    "4. Book a 10 minute review call. Walk through face amount, premium, draft date and beneficiaries.",
    "5. Mark the task Confirm welcome packet received when they have it.",
  ];
  if (!target) return { body: ["I could not find an approved or issue paid client yet.", "", ...steps].join("\n"), staged: [] };
  const staged: CoachStage[] = [
    {
      tool: "prepare_packet",
      args: { policyId: target.id },
      summary: `Save a packet text draft for ${target.client_name}. If a packet PDF is uploaded I attach a secure link. Nothing is sent until you use Approve and send.`,
    },
    {
      tool: "create_task",
      args: { policyId: target.id, clientName: target.client_name, title: "Confirm welcome packet received" },
      summary: `Add the task Confirm welcome packet received for ${target.client_name}.`,
    },
  ];
  return {
    body: [`Packet for ${target.client_name} (${target.carrier}, ${target.pipeline_status || target.status}).`, "", ...steps, "", "Draft text:", packetText(agent, target)].join("\n"),
    staged,
  };
}

function surrenderText(agent: AgentRow, policy: CoachPolicy): string {
  return ensureOptOut(
    `Hi ${firstName(policy.client_name) || "there"}, this is ${agent.name} at ${agent.agency_name || "our office"}. I put together the steps to surrender your prior ${policy.prior_carrier || "carrier"} life insurance policy. Do not cancel your existing coverage until your new policy is in force. Call me and we will do it together.`,
  );
}

function surrender(agent: AgentRow, named: CoachPolicy | null, policies: CoachPolicy[]): CoachReply {
  const target = named ?? policies.find((policy) => policy.prior_carrier || policy.needs_cancel) ?? null;
  if (!target) {
    return {
      body: [
        "Tell me the client name, or add their prior coverage on the client's Documents tab (carrier, policy number, insured, owner, face amount).",
        "",
        "The surrender order never changes:",
        "1. New policy is issued and in force first.",
        "2. Then the owner requests the surrender from the old carrier.",
        "3. Confirm the old policy is canceled and log it.",
      ].join("\n"),
      staged: [],
    };
  }
  const guide = buildSurrenderGuide({
    priorCarrier: target.prior_carrier,
    priorPolicyNumber: target.prior_policy_number,
    priorInsured: target.prior_insured,
    priorOwner: target.prior_owner,
    priorFaceAmount: target.prior_face_amount,
    newPolicyStatus: target.status,
    agencyName: agent.agency_name,
  });
  const lines = [`Surrender plan for ${target.client_name}${target.prior_carrier ? `, prior carrier ${target.prior_carrier}` : ""}.`];
  if (guide.warning) lines.push("", `Hold on: ${guide.warning}`);
  if (!target.prior_carrier) lines.push("", "Prior coverage is not on file yet. Add it on the Documents tab so the guide fills in the carrier details.");
  lines.push("", guide.text.replace(/\n(Prior coverage|How to request the surrender|Carrier contact)\n/g, "\n\n$1\n"));
  const staged: CoachStage[] = [];
  if (canText(target)) {
    staged.push({
      tool: "draft_text",
      args: { policyId: target.id, body: surrenderText(agent, target), label: "surrender" },
      summary: `Save a surrender text draft for ${target.client_name}. Nothing is sent until you use Approve and send.`,
    });
  }
  staged.push({
    tool: "create_task",
    args: { policyId: target.id, clientName: target.client_name, title: "Confirm old policy is canceled" },
    summary: `Add the task Confirm old policy is canceled for ${target.client_name}.`,
  });
  return { body: lines.join("\n"), staged };
}

async function payouts(sql: Sql, agent: AgentRow, today: string, now: string): Promise<CoachReply> {
  const { snap, payouts } = await coachSnapshot(sql, agent.id, today, now);
  const rates = await sql.get<{ n: number }>("SELECT COUNT(*) AS n FROM commission_rates WHERE agent_id = ?", [agent.id]);
  const lines = [] as string[];
  if (!rates?.n) lines.push("You have no commission rates saved, so I cannot project pay yet. Open Payouts, then Rates, and add your rate per carrier.", "");
  lines.push(
    `Comp level ${snap.agent.comp_level || 0}%. Advance ${snap.agent.advance_percent ?? 75}%.`,
    `Next 30 days: ${money(payouts.totals.next30)} expected.`,
    `Still in the pipeline: ${money(payouts.totals.pipeline)}.`,
    `Paid to you this year: ${money(payouts.totals.paidYtd)}.`,
  );
  if (payouts.next.length) {
    lines.push("", "Coming up:");
    payouts.next.slice(0, 5).forEach((item) => lines.push(`${formatDate(item.expectedDate)}: ${money(item.expectedAmount)} ${item.kind === "advance" ? "advance" : `backend ${item.installment} of 3`} for ${item.clientName} (${item.carrier})`));
  }
  if (payouts.totals.lateCount) {
    lines.push("", `${payouts.totals.lateCount} ${payouts.totals.lateCount === 1 ? "payment is" : "payments are"} late, ${money(payouts.totals.lateAmount)} total. Call carrier commissions and ask for the statement date, then mark it received in Payouts.`);
  }
  const risk = snap.metrics.chargebackRisk;
  if (risk.count) lines.push("", `Chargeback risk: ${risk.level}. ${money(risk.amount)} of advance sits on ${risk.count} shaky ${risk.count === 1 ? "policy" : "policies"}. Save those first.`);
  return { body: lines.join("\n"), staged: [] };
}

async function goals(sql: Sql, agent: AgentRow, today: string, now: string): Promise<CoachReply> {
  const { snap } = await coachSnapshot(sql, agent.id, today, now);
  if (!snap.goals.length) return { body: "You have no goals set. Tap Goals on Home and set a monthly premium target. I will track pace daily.", staged: [] };
  const lines = ["Where you stand:"];
  for (const goal of snap.goals) {
    const fmt = goal.metric === "premium" ? money : (value: number) => String(Math.round(value));
    const verdict = goal.pace.status === "ahead" ? "ahead of pace" : goal.pace.status === "close" ? "close to pace" : "behind pace";
    lines.push(`${goal.period === "week" ? "This week" : "This month"} ${goal.metric}: ${fmt(goal.actual)} of ${fmt(goal.target)} (${Math.round(goal.pace.percent * 100)}%), ${verdict}. Projected finish ${fmt(goal.pace.projected)}.`);
  }
  const behind = snap.goals.find((goal) => goal.pace.status === "behind");
  if (behind && behind.metric === "premium") {
    const avg = snap.metrics.avgPremium || 0;
    const gap = Math.max(0, behind.pace.expected - behind.actual);
    if (avg > 0) lines.push("", `To catch up you need about ${Math.ceil(gap / avg)} more deal${Math.ceil(gap / avg) === 1 ? "" : "s"} at your ${money(avg)} average.`);
  }
  return { body: lines.join("\n"), staged: [] };
}

async function game(sql: Sql, agent: AgentRow, today: string, now: string): Promise<CoachReply> {
  const { snap } = await coachSnapshot(sql, agent.id, today, now);
  const g = snap.game;
  const lines = [
    `Level ${g.level.level} ${g.level.rank}. ${g.xp.toLocaleString()} XP, ${Math.max(0, g.level.next - g.xp).toLocaleString()} to the next level.`,
    `Streak: ${g.streak.current} day${g.streak.current === 1 ? "" : "s"} (best ${g.streak.best}). ${g.activeToday ? "Today counts already." : "Log activity today to keep it alive."}`,
    `Badges: ${g.badges.filter((badge) => badge.earned).length} of ${g.badges.length}.`,
  ];
  const open = g.challenges.filter((challenge) => !challenge.done);
  if (open.length) lines.push("", "Closest weekly challenge:", ...open.sort((a, b) => b.progress / b.target - a.progress / a.target).slice(0, 2).map((c) => `${c.name}: ${c.progress} of ${c.target} (+${c.xp} XP)`));
  return { body: lines.join("\n"), staged: [] };
}

async function metrics(sql: Sql, agent: AgentRow, today: string, now: string): Promise<CoachReply> {
  const { snap } = await coachSnapshot(sql, agent.id, today, now);
  const m = snap.metrics;
  return {
    body: [
      "This month:",
      `Dials ${m.dials}, contacts ${m.contacts}, appointments ${m.appointments}, presentations ${m.presentations}, closes ${m.closes}.`,
      `Close rate ${pct(m.closeRate)}. Contact rate ${pct(m.contactRate)}.`,
      `CPA ${m.cpa == null ? "not enough data" : money(m.cpa)}. ROI ${pct(m.roi)}.`,
      `Persistency ${pct(m.persistency)}. Placement ${pct(m.placementRate)}. Avg premium ${m.avgPremium == null ? "not enough data" : money(m.avgPremium)}.`,
    ].join("\n"),
    staged: [],
  };
}

async function followups(sql: Sql, agent: AgentRow, policies: CoachPolicy[], today: string): Promise<CoachReply> {
  const tasks = await sql.all<{ title: string; client_name: string; due_date: string | null }>(
    "SELECT title, client_name, due_date FROM crm_tasks WHERE agent_id = ? AND done_at IS NULL ORDER BY COALESCE(due_date, '9999') ASC LIMIT 40",
    [agent.id],
  );
  const due = tasks.filter((task) => !task.due_date || task.due_date <= today);
  const lines = [due.length ? `${due.length} follow-up${due.length === 1 ? "" : "s"} due now:` : "No tasks are due today."];
  due.slice(0, 8).forEach((task, index) => lines.push(`${index + 1}. ${task.title}${task.client_name ? `, ${task.client_name}` : ""}${task.due_date && task.due_date < today ? ` (overdue since ${formatDate(task.due_date)})` : ""}`));
  const stale = policies.filter((policy) => policy.pipeline_status === "Approved" && policy.approved_at && policy.approved_at.slice(0, 10) <= addDaysIso(today, -15));
  if (stale.length) lines.push("", `${stale.length} approved deal${stale.length === 1 ? " has" : "s have"} not been issue paid in 15+ days. Call the carrier: ${stale.slice(0, 4).map((p) => p.client_name).join(", ")}.`);
  const risky = policies.filter((policy) => isAtRisk(policy.status, Boolean(policy.potential_lapse))).length;
  if (risky) lines.push("", `${risky} at-risk ${risky === 1 ? "policy needs" : "policies need"} a save call. Ask me "who is at risk" for the plan.`);
  return { body: lines.join("\n"), staged: [] };
}

function textDraft(agent: AgentRow, named: CoachPolicy | null, policies: CoachPolicy[]): CoachReply {
  if (!named) {
    return { body: `Tell me the client's name and what the text is for (retention, packet, surrender or a check-in). Example: "text ${policies[0]?.client_name ?? "Elena Voss"} about her missed payment".`, staged: [] };
  }
  if (!canText(named)) return { body: `${named.client_name} opted out of texts or has no phone on file. Call instead.`, staged: [] };
  if (isAtRisk(named.status, Boolean(named.potential_lapse))) {
    return {
      body: `${named.client_name} is ${named.status}. I will use the retention template so it says the right thing about grace and lapse.`,
      staged: [{ tool: "draft_follow_up", args: { policyId: named.id, tone: "friendly" }, summary: `Save a friendly retention text draft for ${named.client_name}. Nothing is sent until you use Approve and send.` }],
    };
  }
  const body = ensureOptOut(
    `Hi ${firstName(named.client_name) || "there"}, this is ${agent.name} at ${agent.agency_name || "our office"}. Just checking in on your ${named.carrier} life insurance policy. Any questions at all, text me back or call ${agent.phone || "me"}.`,
  );
  return {
    body: ["Here is a check-in draft:", "", body].join("\n"),
    staged: [{ tool: "draft_text", args: { policyId: named.id, body, label: "check-in" }, summary: `Save this check-in text draft for ${named.client_name}. Nothing is sent until you use Approve and send.` }],
  };
}

function help(agent: AgentRow): CoachReply {
  return {
    body: [
      `I'm your Palace Coach, ${firstName(agent.name) || "agent"}. I work off your own book and numbers. Ask me to:`,
      "1. Find at-risk policies and draft save texts",
      "2. Send a policy packet, step by step",
      "3. Walk a surrender with the old carrier, step by step",
      "4. Draft a client text or list today's follow-ups",
      "5. Explain your commission, payouts and chargeback risk",
      "6. Check goal pace, XP, streaks and badges",
      "",
      "I never send or change anything on my own. Every action shows up as a card you approve.",
    ].join("\n"),
    staged: [],
  };
}

function addDaysIso(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
