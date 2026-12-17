import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { VA_CATEGORIES } from "../src/domain/va";
import { sanitizePrefs } from "../src/domain/prefs";
import type { Env } from "../src/server/env";
import { createPolicy, HttpError, insertAgent } from "../src/server/repo";
import { VA_SQL } from "../src/server/schema";
import {
  applyAgentAction,
  applyVaAction,
  addAgentComment,
  createVaAccount,
  createWorkOrder,
  getVa,
  getWorkOrder,
  listVaQueue,
  listWorkOrders,
  revokeVaAccount,
  workOrderEmail,
} from "../src/server/va";
import { createSql } from "./helpers";
import { app } from "../worker/index";

const NOW = "2026-12-17T15:00:00.000Z";

describe("VA desk", () => {
  it("keeps VA Desk in the navigation after Retention for saved layouts", () => {
    expect(sanitizePrefs({}).nav.order.indexOf("va")).toBeGreaterThan(sanitizePrefs({}).nav.order.indexOf("retention"));
    const old = sanitizePrefs({ nav: { order: ["home", "production", "arena"] } });
    expect(old.nav.order.indexOf("agency")).toBe(1);
    expect(old.nav.order[old.nav.order.indexOf("retention") + 1]).toBe("va");
  });

  it("creates, filters, comments, and isolates work orders", async () => {
    const sql = createSql();
    const casey = await insertAgent(sql, { email: "casey@example.com", passwordHash: "x", name: "Casey", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now: NOW });
    const jordan = await insertAgent(sql, { email: "jordan@example.com", passwordHash: "x", name: "Jordan", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now: NOW });
    await createPolicy(sql, casey.id, { clientName: "Elena Voss", phone: "555-010-0101", carrier: "Northstar", policyNumber: "NS-1", status: "Active" }, NOW);
    const policy = await sql.get<{ id: string }>("SELECT id FROM policies WHERE agent_id = ?", [casey.id]);
    const ada = await createVaAccount(sql, casey.id, { name: "Ada VA", email: "ada.va@example.com", password: "temporary12" }, NOW);
    const blake = await createVaAccount(sql, casey.id, { name: "Blake VA", email: "blake.va@example.com", password: "temporary12" }, NOW);
    const other = await createVaAccount(sql, jordan.id, { name: "Other VA", email: "other.va@example.com", password: "temporary12" }, NOW);
    await expect(createVaAccount(sql, casey.id, { name: "Dup", email: "casey@example.com", password: "temporary12" }, NOW)).rejects.toMatchObject({ status: 409 });

    const linked = await createWorkOrder(sql, casey.id, {
      category: "Surrender Policy",
      priority: "Urgent",
      instructions: "Call Northstar and get a confirmation number.",
      policyId: policy?.id,
      assignedVaId: ada.id,
      dueDate: "2026-12-20",
    }, NOW);
    expect(linked.order.clientName).toBe("Elena Voss");
    expect(linked.order.policyNumber).toBe("NS-1");
    expect(linked.assigneeEmail).toBe("ada.va@example.com");
    const note = workOrderEmail({
      portalUrl: "https://desk.example/va",
      vaName: "Ada VA",
      category: linked.order.category,
      clientName: linked.order.clientName,
      carrier: linked.order.carrier,
      policyNumber: linked.order.policyNumber,
      priority: linked.order.priority,
      dueDate: linked.order.dueDate,
      instructions: linked.order.instructions,
    });
    expect(note.subject).toContain("Surrender Policy");
    expect(note.html).toContain("Premium Palace");
    expect(note.text).toContain("https://desk.example/va");

    const open = await createWorkOrder(sql, casey.id, {
      category: "Forms & Paperwork",
      priority: "Low",
      instructions: "Anyone on the desk can print the forms.",
      clientName: "Walk-in Client",
    }, NOW);
    expect(open.assigneeEmail).toBeNull();
    expect(VA_CATEGORIES).toContain("Billing / Draft Fix");

    const urgent = await listWorkOrders(sql, casey.id, { status: "Open", category: "Surrender Policy" });
    expect(urgent.map((order) => order.id)).toEqual([linked.order.id]);
    expect((await listWorkOrders(sql, jordan.id, {})).some((order) => order.clientName === "Elena Voss")).toBe(false);
    await expect(getWorkOrder(sql, jordan.id, linked.order.id)).rejects.toBeInstanceOf(HttpError);

    const adaAccount = await getVa(sql, ada.id);
    const blakeAccount = await getVa(sql, blake.id);
    const otherAccount = await getVa(sql, other.id);
    if (!adaAccount || !blakeAccount || !otherAccount) throw new Error("missing va");
    expect((await listVaQueue(sql, adaAccount, {})).map((order) => order.id).sort()).toEqual([linked.order.id, open.order.id].sort());
    expect((await listVaQueue(sql, blakeAccount, {})).map((order) => order.id)).toEqual([open.order.id]);
    expect(await listVaQueue(sql, otherAccount, {})).toEqual([]);
    await expect(applyVaAction(sql, otherAccount, linked.order.id, "start", "", NOW)).rejects.toMatchObject({ status: 404 });

    const started = await applyVaAction(sql, adaAccount, linked.order.id, "start", "Calling now.", NOW);
    expect(started.status).toBe("In Progress");
    expect(started.comments?.[0]?.body).toBe("Calling now.");
    const waiting = await applyVaAction(sql, adaAccount, linked.order.id, "waiting", "Need the signed form.", NOW);
    expect(waiting.status).toBe("Waiting on Agent");
    const talked = await addAgentComment(sql, casey.id, "Casey", linked.order.id, "Form is in the packet.", NOW);
    expect(talked.comments?.map((item) => item.authorRole)).toEqual(["va", "va", "agent"]);
    const done = await applyVaAction(sql, adaAccount, linked.order.id, "complete", "Confirmation NS-440.", NOW);
    expect(done.status).toBe("Completed");
    const reopened = await applyAgentAction(sql, casey.id, "Casey", linked.order.id, "reopen", "", NOW);
    expect(reopened.status).toBe("Open");
    const cancelled = await applyAgentAction(sql, casey.id, "Casey", open.order.id, "cancel", "Client called back.", NOW);
    expect(cancelled.status).toBe("Cancelled");

    const tokens = await revokeVaAccount(sql, casey.id, ada.id, NOW);
    expect(tokens).toEqual([]);
    await expect(createWorkOrder(sql, casey.id, {
      category: "Other",
      priority: "Normal",
      instructions: "Should not assign a revoked VA.",
      clientName: "Elena Voss",
      assignedVaId: ada.id,
    }, NOW)).rejects.toMatchObject({ status: 400 });
  });

  it("matches the migration file used by the runtime schema check", () => {
    const file = readFileSync(new URL("../migrations/0019_va.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(VA_SQL);
  });
});

function fakeD1(db: DatabaseSync): Env["DB"] {
  function statement(sql: string, params: unknown[]) {
    const values = params as SQLInputValue[];
    return {
      async all() {
        return { results: db.prepare(sql).all(...values) };
      },
      async first() {
        return db.prepare(sql).get(...values) ?? null;
      },
      async run() {
        db.prepare(sql).run(...values);
        return { success: true };
      },
    };
  }
  return {
    prepare(sql: string) {
      const bound = (params: unknown[]) => statement(sql, params);
      return {
        bind(...params: unknown[]) {
          return bound(params);
        },
        all: () => bound([]).all(),
        first: () => bound([]).first(),
        run: () => bound([]).run(),
      };
    },
  } as unknown as Env["DB"];
}

function memoryKv(): Env["SESSIONS"] {
  const store = new Map<string, string>();
  return {
    get: async (key: string) => store.get(key) ?? null,
    put: async (key: string, value: string) => {
      store.set(key, value);
    },
    delete: async (key: string) => {
      store.delete(key);
    },
  } as unknown as Env["SESSIONS"];
}

const MIGRATIONS = [
  "0001_init.sql", "0002_assistant.sql", "0003_teams.sql", "0004_comp.sql", "0005_sign_ins.sql",
  "0006_account_controls.sql", "0007_documents.sql", "0008_carriers.sql", "0009_owner_invites.sql",
  "0010_pipeline.sql", "0011_agency.sql", "0012_workspace.sql", "0013_platform.sql", "0014_v2.sql",
  "0015_custom.sql", "0016_thrive_comp.sql", "0017_advance_terms.sql", "0018_email_verification.sql",
];

describe("VA portal routes", () => {
  const origin = "https://desk.example";
  const db = new DatabaseSync(":memory:");
  const env = {
    DB: fakeD1(db),
    SESSIONS: memoryKv(),
    EMAIL_PROVIDER: "none",
    APP_URL: origin,
    ALLOW_FREE_TRIAL: "true",
    BILLING_MODE: "preview",
  } as Env;
  const calls: { url: string; body: { to?: string[]; subject?: string; html?: string } }[] = [];
  let originalFetch: typeof fetch;

  beforeAll(() => {
    for (const file of MIGRATIONS) db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
    originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url !== "https://api.resend.com/emails") throw new Error(`unexpected fetch ${url}`);
      calls.push({ url, body: JSON.parse(String(init?.body)) as { to?: string[]; subject?: string; html?: string } });
      return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
    }) as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  function cookieFrom(response: Response): string {
    const header = response.headers.get("set-cookie") ?? "";
    return header.split(";")[0] ?? "";
  }

  async function post(path: string, body: unknown, cookie = "") {
    return app.request(`${origin}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(body),
    }, env);
  }

  async function get(path: string, cookie = "") {
    return app.request(`${origin}${path}`, { headers: cookie ? { Cookie: cookie } : {} }, env);
  }

  it("boots the VA tables, blocks the CRM, and emails an assigned VA when Resend is on", async () => {
    expect((await app.request(`${origin}/api/health`, { method: "GET" }, env)).status).toBe(200);
    expect(db.prepare("SELECT name FROM sqlite_master WHERE name = 'va_work_orders'").get()).toBeTruthy();

    const { hashPassword } = await import("../src/server/passwords");
    const passwordHash = await hashPassword("DeskPass123!");
    db.prepare(
      "INSERT INTO agents (id, email, password_hash, name, email_verified_at, subscription_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)",
    ).run("agent-1", "casey@example.com", passwordHash, "Casey", NOW, NOW, NOW);
    db.prepare(
      "INSERT INTO agents (id, email, password_hash, name, email_verified_at, subscription_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)",
    ).run("agent-2", "jordan@example.com", passwordHash, "Jordan", NOW, NOW, NOW);

    const caseyLogin = await post("/api/auth/login", { email: "casey@example.com", password: "DeskPass123!" });
    expect(caseyLogin.status).toBe(200);
    const caseyCookie = cookieFrom(caseyLogin);
    const jordanLogin = await post("/api/auth/login", { email: "jordan@example.com", password: "DeskPass123!" });
    const jordanCookie = cookieFrom(jordanLogin);

    const createdVa = await post("/api/va-desk/vas", { name: "Ada VA", email: "ada.va@example.com", password: "temporary12" }, caseyCookie);
    expect(createdVa.status).toBe(201);
    const vaBody = (await createdVa.json()) as { va: { id: string } };
    const otherVa = await post("/api/va-desk/vas", { name: "Blake VA", email: "blake.va@example.com", password: "temporary12" }, jordanCookie);
    expect(otherVa.status).toBe(201);

    env.EMAIL_PROVIDER = "resend";
    env.EMAIL_API_KEY = "re_test";
    env.EMAIL_FROM = "Palace Desk <desk@premiumpalace.example>";
    const before = calls.length;
    const created = await post("/api/va-desk/orders", {
      category: "Claims Support",
      priority: "High",
      instructions: "Ask for the claim number.",
      clientName: "Elena Voss",
      carrier: "Northstar",
      policyNumber: "NS-9",
      phone: "555",
      assignedVaId: vaBody.va.id,
    }, caseyCookie);
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { emailSent: boolean; order: { id: string } };
    expect(createdBody.emailSent).toBe(true);
    expect(calls.length).toBe(before + 1);
    expect(calls.at(-1)?.body.to).toEqual(["ada.va@example.com"]);
    expect(calls.at(-1)?.body.html).toContain("Premium Palace");

    const vaLogin = await post("/api/auth/login", { email: "ada.va@example.com", password: "temporary12" });
    expect(vaLogin.status).toBe(200);
    const vaPayload = (await vaLogin.json()) as { role: string; va: { portalUrl: string } };
    expect(vaPayload.role).toBe("va");
    expect(vaPayload.va.portalUrl).toBe(`${origin}/va`);
    const vaCookie = cookieFrom(vaLogin);

    for (const path of ["/api/policies", "/api/v2/payouts", "/api/v2/home", "/api/v2/commission-totals", "/api/va-desk/orders"]) {
      const blocked = await get(path, vaCookie);
      expect(blocked.status, path).toBe(403);
    }
    const settings = await app.request(`${origin}/api/settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Origin: origin, Cookie: vaCookie },
      body: JSON.stringify({ phone: "555" }),
    }, env);
    expect(settings.status).toBe(403);

    const queue = await get("/api/va/orders", vaCookie);
    expect(queue.status).toBe(200);
    const queueBody = (await queue.json()) as { orders: { id: string; clientName: string }[] };
    expect(queueBody.orders.map((order) => order.clientName)).toEqual(["Elena Voss"]);
    const summary = await get("/api/va/summary", vaCookie);
    expect(await summary.json()).toMatchObject({ summary: { open: 1, inProgress: 0, waiting: 0, completed: 0 } });

    const blakeLogin = await post("/api/auth/login", { email: "blake.va@example.com", password: "temporary12" });
    const blakeCookie = cookieFrom(blakeLogin);
    const hidden = await get("/api/va/orders", blakeCookie);
    expect(await hidden.json()).toMatchObject({ orders: [] });
    const missing = await get(`/api/va/orders/${createdBody.order.id}`, blakeCookie);
    expect(missing.status).toBe(404);

    const started = await post(`/api/va/orders/${createdBody.order.id}/status`, { action: "start", comment: "On it." }, vaCookie);
    expect(started.status).toBe(200);
    expect(await started.json()).toMatchObject({ order: { status: "In Progress" } });
    const commented = await post(`/api/va/orders/${createdBody.order.id}/comments`, { body: "Claim number pending." }, vaCookie);
    expect(commented.status).toBe(200);
    const thread = (await commented.json()) as { order: { comments: { body: string }[] } };
    expect(thread.order.comments.map((item) => item.body)).toEqual(["On it.", "Claim number pending."]);

    const revoked = await post(`/api/va-desk/vas/${vaBody.va.id}/revoke`, {}, caseyCookie);
    expect(revoked.status).toBe(200);
    const afterRevoke = await get("/api/va/orders", vaCookie);
    expect(afterRevoke.status).toBe(401);
  });
});
