import {
  isVaAgentAction,
  isVaCategory,
  isVaPortalAction,
  isVaPriority,
  isVaStatus,
  statusForAgentAction,
  statusForPortalAction,
  type VaPortalAction,
  type VaStatus,
} from "../domain/va";
import { hashPassword } from "./passwords";
import { HttpError, getAgentByEmail } from "./repo";
import type { Sql } from "./sql";

export type VaAccount = {
  id: string;
  sponsor_agent_id: string;
  email: string;
  password_hash: string;
  name: string;
  active: number;
  created_at: string;
  updated_at: string;
};

type OrderRow = {
  id: string;
  agent_id: string;
  policy_id: string | null;
  client_name: string;
  carrier: string;
  policy_number: string;
  phone: string;
  category: string;
  priority: string;
  status: string;
  due_date: string | null;
  instructions: string;
  assigned_va_id: string | null;
  assignee_name: string | null;
  created_at: string;
  updated_at: string;
};

type CommentRow = {
  id: string;
  work_order_id: string;
  author_id: string;
  author_role: string;
  author_name: string;
  body: string;
  created_at: string;
};

export type WorkOrderInput = {
  category: string;
  priority: string;
  dueDate?: string | null;
  instructions: string;
  policyId?: string | null;
  clientName?: string;
  carrier?: string;
  policyNumber?: string;
  phone?: string;
  assignedVaId?: string | null;
};

const ORDER_SELECT = `
  SELECT o.*, v.name AS assignee_name
  FROM va_work_orders o
  LEFT JOIN va_accounts v ON v.id = o.assigned_va_id
`;

export async function vaEmailExists(sql: Sql, email: string): Promise<boolean> {
  const row = await sql.get<{ id: string }>("SELECT id FROM va_accounts WHERE email = ?", [email.trim().toLowerCase()]);
  return Boolean(row);
}

export async function getVaByEmail(sql: Sql, email: string): Promise<VaAccount | undefined> {
  return sql.get<VaAccount>("SELECT * FROM va_accounts WHERE email = ?", [email.trim().toLowerCase()]);
}

export async function getVa(sql: Sql, id: string): Promise<VaAccount | undefined> {
  return sql.get<VaAccount>("SELECT * FROM va_accounts WHERE id = ?", [id]);
}

export async function presentVa(sql: Sql, va: VaAccount, appUrl: string) {
  const sponsor = await sql.get<{ name: string }>("SELECT name FROM agents WHERE id = ?", [va.sponsor_agent_id]);
  return {
    id: va.id,
    name: va.name,
    email: va.email,
    sponsorName: sponsor?.name || "your agent",
    portalUrl: `${appUrl.replace(/\/$/, "")}/va`,
  };
}

export async function listVaAccounts(sql: Sql, agentId: string) {
  const rows = await sql.all<VaAccount>(
    "SELECT * FROM va_accounts WHERE sponsor_agent_id = ? ORDER BY active DESC, name COLLATE NOCASE",
    [agentId],
  );
  return rows.map(publicVa);
}

export async function createVaAccount(
  sql: Sql,
  agentId: string,
  input: { name: string; email: string; password: string },
  now: string,
) {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name || name.length > 80) throw new HttpError("Enter the VA's name.", 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError("Enter a valid email.", 400);
  if (input.password.length < 10) throw new HttpError("Use at least 10 characters for the temporary password.", 400);
  if (await getAgentByEmail(sql, email) || (await vaEmailExists(sql, email))) {
    throw new HttpError("An account with that email already exists.", 409);
  }
  const id = crypto.randomUUID();
  await sql.run(
    `INSERT INTO va_accounts (id, sponsor_agent_id, email, password_hash, name, active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    [id, agentId, email, await hashPassword(input.password), name, now, now],
  );
  const saved = await getVa(sql, id);
  if (!saved) throw new HttpError("The VA account could not be created.", 500);
  return publicVa(saved);
}

export async function revokeVaAccount(sql: Sql, agentId: string, vaId: string, now: string): Promise<string[]> {
  const va = await ownedVa(sql, agentId, vaId);
  await sql.run("UPDATE va_accounts SET active = 0, updated_at = ? WHERE id = ?", [now, va.id]);
  const tokens = await sql.all<{ token: string }>("SELECT token FROM va_sessions WHERE va_id = ?", [va.id]);
  await sql.run("DELETE FROM va_sessions WHERE va_id = ?", [va.id]);
  return tokens.map((row) => row.token);
}

export async function searchBook(sql: Sql, agentId: string, query: string) {
  const q = query.trim();
  const like = `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
  return sql.all<{ id: string; client_name: string; carrier: string; policy_number: string; phone: string }>(
    `SELECT id, client_name, carrier, policy_number, phone FROM policies
     WHERE agent_id = ?
       AND (? = '' OR client_name LIKE ? ESCAPE '\\' OR carrier LIKE ? ESCAPE '\\' OR policy_number LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')
     ORDER BY updated_at DESC
     LIMIT 20`,
    [agentId, q, like, like, like, like],
  );
}

export async function createWorkOrder(sql: Sql, agentId: string, input: WorkOrderInput, now: string) {
  const category = input.category.trim();
  const priority = (input.priority || "Normal").trim();
  const instructions = input.instructions.trim();
  if (!isVaCategory(category)) throw new HttpError("Choose a work order category.", 400);
  if (!isVaPriority(priority)) throw new HttpError("Choose a priority.", 400);
  if (!instructions) throw new HttpError("Add instructions for the VA.", 400);
  if (instructions.length > 4000) throw new HttpError("Instructions need to be 4000 characters or fewer.", 400);
  const dueDate = cleanDueDate(input.dueDate);
  const policyId = input.policyId?.trim() || null;
  let clientName = input.clientName?.trim() ?? "";
  let carrier = input.carrier?.trim() ?? "";
  let policyNumber = input.policyNumber?.trim() ?? "";
  let phone = input.phone?.trim() ?? "";
  if (policyId) {
    const policy = await sql.get<{ id: string; client_name: string; carrier: string; policy_number: string; phone: string }>(
      "SELECT id, client_name, carrier, policy_number, phone FROM policies WHERE id = ? AND agent_id = ?",
      [policyId, agentId],
    );
    if (!policy) throw new HttpError("That policy is not in your book.", 404);
    clientName = policy.client_name;
    carrier = policy.carrier;
    policyNumber = policy.policy_number;
    phone = policy.phone;
  } else if (!clientName) {
    throw new HttpError("Enter the client name, or pick a policy from your book.", 400);
  }
  const assignedVaId = input.assignedVaId?.trim() || null;
  if (assignedVaId) {
    const va = await ownedVa(sql, agentId, assignedVaId);
    if (!va.active) throw new HttpError("That VA is turned off. Pick an active VA or leave it unassigned.", 400);
  }
  const id = crypto.randomUUID();
  await sql.run(
    `INSERT INTO va_work_orders (
      id, agent_id, policy_id, client_name, carrier, policy_number, phone, category, priority, status,
      due_date, instructions, assigned_va_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?, ?, ?, ?)`,
    [id, agentId, policyId, clientName, carrier, policyNumber, phone, category, priority, dueDate, instructions, assignedVaId, now, now],
  );
  const order = await mustOrder(sql, id);
  const assignee = assignedVaId ? await getVa(sql, assignedVaId) : undefined;
  return { order: publicOrder(order), assigneeEmail: assignee?.email ?? null, assigneeName: assignee?.name ?? null };
}

export async function listWorkOrders(sql: Sql, agentId: string, filter: { status?: string; category?: string }) {
  const { where, params } = filterSql(filter);
  const rows = await sql.all<OrderRow>(
    `${ORDER_SELECT} WHERE o.agent_id = ? ${where} ${orderBy()}`,
    [agentId, ...params],
  );
  return rows.map((row) => publicOrder(row));
}

export async function getWorkOrder(sql: Sql, agentId: string, orderId: string) {
  const row = await sql.get<OrderRow>(`${ORDER_SELECT} WHERE o.id = ? AND o.agent_id = ?`, [orderId, agentId]);
  if (!row) throw new HttpError("That work order was not found.", 404);
  return { ...publicOrder(row), comments: await commentsFor(sql, row.id) };
}

export async function addAgentComment(sql: Sql, agentId: string, agentName: string, orderId: string, body: string, now: string) {
  await getWorkOrder(sql, agentId, orderId);
  await insertComment(sql, orderId, { id: agentId, role: "agent", name: agentName }, body, now);
  await sql.run("UPDATE va_work_orders SET updated_at = ? WHERE id = ? AND agent_id = ?", [now, orderId, agentId]);
  return getWorkOrder(sql, agentId, orderId);
}

export async function applyAgentAction(
  sql: Sql,
  agentId: string,
  agentName: string,
  orderId: string,
  action: string,
  comment: string,
  now: string,
) {
  if (!isVaAgentAction(action)) throw new HttpError("Choose reopen, cancel, or complete.", 400);
  await getWorkOrder(sql, agentId, orderId);
  await sql.run("UPDATE va_work_orders SET status = ?, updated_at = ? WHERE id = ? AND agent_id = ?", [
    statusForAgentAction(action),
    now,
    orderId,
    agentId,
  ]);
  if (comment.trim()) await insertComment(sql, orderId, { id: agentId, role: "agent", name: agentName }, comment, now);
  return getWorkOrder(sql, agentId, orderId);
}

export async function vaSummary(sql: Sql, va: VaAccount) {
  const rows = await visibleOrders(sql, va, {}, "");
  const count = (status: VaStatus) => rows.filter((row) => row.status === status).length;
  return {
    open: count("Open"),
    inProgress: count("In Progress"),
    waiting: count("Waiting on Agent"),
    completed: count("Completed"),
  };
}

export async function listVaQueue(sql: Sql, va: VaAccount, filter: { status?: string; category?: string }) {
  const rows = await visibleOrders(sql, va, filter, "throw");
  return rows.map((row) => publicOrder(row));
}

export async function getVaWorkOrder(sql: Sql, va: VaAccount, orderId: string) {
  const row = await visibleOrder(sql, va, orderId);
  return { ...publicOrder(row), comments: await commentsFor(sql, row.id) };
}

export async function applyVaAction(sql: Sql, va: VaAccount, orderId: string, action: string, comment: string, now: string) {
  if (!isVaPortalAction(action)) throw new HttpError("Choose start, waiting, or complete.", 400);
  const row = await visibleOrder(sql, va, orderId);
  if (row.status === "Cancelled" || row.status === "Completed") {
    throw new HttpError("This work order is already closed. Ask the agent to reopen it.", 400);
  }
  const next = statusForPortalAction(action as VaPortalAction);
  await sql.run("UPDATE va_work_orders SET status = ?, assigned_va_id = ?, updated_at = ? WHERE id = ?", [next, va.id, now, row.id]);
  if (comment.trim()) await insertComment(sql, row.id, { id: va.id, role: "va", name: va.name }, comment, now);
  return getVaWorkOrder(sql, va, row.id);
}

export async function addVaComment(sql: Sql, va: VaAccount, orderId: string, body: string, now: string) {
  const row = await visibleOrder(sql, va, orderId);
  await insertComment(sql, row.id, { id: va.id, role: "va", name: va.name }, body, now);
  await sql.run("UPDATE va_work_orders SET updated_at = ? WHERE id = ?", [now, row.id]);
  return getVaWorkOrder(sql, va, row.id);
}

export function workOrderEmail(input: {
  portalUrl: string;
  vaName: string;
  category: string;
  clientName: string;
  carrier: string;
  policyNumber: string;
  priority: string;
  dueDate: string | null;
  instructions: string;
}) {
  const subject = `New VA work order: ${input.category}`;
  const due = input.dueDate || "No due date";
  const policy = [input.carrier, input.policyNumber].filter(Boolean).join(" · ") || "No policy number";
  const text = [
    "Premium Palace",
    "",
    `Hi ${input.vaName},`,
    "",
    "A new work order is waiting on the VA Portal.",
    "",
    `Category: ${input.category}`,
    `Client: ${input.clientName || "Not listed"}`,
    `Policy: ${policy}`,
    `Priority: ${input.priority}`,
    `Due: ${due}`,
    "",
    input.instructions,
    "",
    `Open the VA Portal: ${input.portalUrl}`,
  ].join("\n");
  const html = `<!doctype html>
<html><body style="margin:0;background:#0a0a0a;color:#f5f5f5;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0a;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#141414;border:1px solid #3a3018;">
        <tr><td style="padding:28px 32px;border-bottom:1px solid #3a3018;">
          <p style="margin:0;font-family:Georgia,serif;letter-spacing:0.18em;text-transform:uppercase;font-size:11px;color:#d4af37;">Premium Palace</p>
          <h1 style="margin:8px 0 0;font-family:Georgia,serif;font-weight:normal;font-size:28px;color:#f5f5f5;">VA Desk</h1>
        </td></tr>
        <tr><td style="padding:28px 32px;font-family:Georgia,serif;font-size:16px;line-height:1.5;">
          <p style="margin:0 0 16px;">Hi ${escapeHtml(input.vaName)}, a new work order is assigned to you.</p>
          <p style="margin:0 0 8px;color:#d4af37;">${escapeHtml(input.category)} · ${escapeHtml(input.priority)}</p>
          <p style="margin:0 0 8px;">${escapeHtml(input.clientName || "Client not listed")}</p>
          <p style="margin:0 0 16px;color:#c8c2b4;">${escapeHtml(policy)} · Due ${escapeHtml(due)}</p>
          <p style="margin:0 0 24px;white-space:pre-wrap;">${escapeHtml(input.instructions)}</p>
          <a href="${escapeHtml(input.portalUrl)}" style="display:inline-block;background:#d4af37;color:#0a0a0a;text-decoration:none;padding:12px 20px;font-family:sans-serif;font-size:14px;font-weight:600;">Open VA Portal</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  return { subject, text, html };
}

async function visibleOrders(sql: Sql, va: VaAccount, filter: { status?: string; category?: string }, invalid: "throw" | "") {
  const status = cleanFilter(filter.status, isVaStatus, "status", invalid);
  const category = cleanFilter(filter.category, isVaCategory, "category", invalid);
  return sql.all<OrderRow>(
    `${ORDER_SELECT}
     WHERE o.agent_id = ?
       AND (o.assigned_va_id IS NULL OR o.assigned_va_id = ?)
       AND (? = '' OR o.status = ?)
       AND (? = '' OR o.category = ?)
     ${orderBy()}`,
    [va.sponsor_agent_id, va.id, status, status, category, category],
  );
}

async function visibleOrder(sql: Sql, va: VaAccount, orderId: string) {
  const row = await sql.get<OrderRow>(
    `${ORDER_SELECT} WHERE o.id = ? AND o.agent_id = ? AND (o.assigned_va_id IS NULL OR o.assigned_va_id = ?)`,
    [orderId, va.sponsor_agent_id, va.id],
  );
  if (!row) throw new HttpError("That work order was not found.", 404);
  return row;
}

async function ownedVa(sql: Sql, agentId: string, vaId: string) {
  const va = await sql.get<VaAccount>("SELECT * FROM va_accounts WHERE id = ? AND sponsor_agent_id = ?", [vaId, agentId]);
  if (!va) throw new HttpError("That VA was not found on your desk.", 404);
  return va;
}

async function mustOrder(sql: Sql, id: string) {
  const row = await sql.get<OrderRow>(`${ORDER_SELECT} WHERE o.id = ?`, [id]);
  if (!row) throw new HttpError("That work order was not found.", 404);
  return row;
}

async function commentsFor(sql: Sql, orderId: string) {
  const rows = await sql.all<CommentRow>(
    "SELECT * FROM va_work_order_comments WHERE work_order_id = ? ORDER BY created_at ASC",
    [orderId],
  );
  return rows.map((row) => ({
    id: row.id,
    authorName: row.author_name,
    authorRole: row.author_role,
    body: row.body,
    createdAt: row.created_at,
  }));
}

async function insertComment(
  sql: Sql,
  orderId: string,
  author: { id: string; role: "agent" | "va"; name: string },
  body: string,
  now: string,
) {
  const text = body.trim();
  if (!text) throw new HttpError("Write a comment first.", 400);
  if (text.length > 2000) throw new HttpError("Comments need to be 2000 characters or fewer.", 400);
  await sql.run(
    `INSERT INTO va_work_order_comments (id, work_order_id, author_id, author_role, author_name, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), orderId, author.id, author.role, author.name, text, now],
  );
}

function filterSql(filter: { status?: string; category?: string }) {
  const status = cleanFilter(filter.status, isVaStatus, "status", "throw");
  const category = cleanFilter(filter.category, isVaCategory, "category", "throw");
  return {
    status,
    category,
    where: "AND (? = '' OR o.status = ?) AND (? = '' OR o.category = ?)",
    params: [status, status, category, category] as string[],
  };
}

function cleanFilter(value: string | undefined, check: (value: string) => boolean, label: string, invalid: "throw" | ""): string {
  const text = value?.trim() ?? "";
  if (!text) return "";
  if (!check(text)) {
    if (invalid === "throw") throw new HttpError(`That ${label} filter is not recognized.`, 400);
    return "";
  }
  return text;
}

function cleanDueDate(value: string | null | undefined): string | null {
  const text = value?.trim() ?? "";
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) {
    throw new HttpError("Due date needs a date like YYYY-MM-DD.", 400);
  }
  return text;
}

function orderBy(): string {
  return `ORDER BY CASE o.priority WHEN 'Urgent' THEN 0 WHEN 'High' THEN 1 WHEN 'Normal' THEN 2 ELSE 3 END,
    CASE WHEN o.due_date IS NULL OR o.due_date = '' THEN 1 ELSE 0 END,
    o.due_date ASC, o.updated_at DESC`;
}

function publicVa(va: VaAccount) {
  return { id: va.id, name: va.name, email: va.email, active: Boolean(va.active), createdAt: va.created_at };
}

function publicOrder(row: OrderRow) {
  return {
    id: row.id,
    policyId: row.policy_id,
    clientName: row.client_name,
    carrier: row.carrier,
    policyNumber: row.policy_number,
    phone: row.phone,
    category: row.category,
    priority: row.priority,
    status: row.status,
    dueDate: row.due_date,
    instructions: row.instructions,
    assignedVaId: row.assigned_va_id,
    assigneeName: row.assignee_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
