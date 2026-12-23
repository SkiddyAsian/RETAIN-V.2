import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { homeData, productionFor } from "../src/server/v2";
import { canUseLoaPortal, requireManagerPortal } from "../src/server/loa";
import { insertAgent } from "../src/server/repo";
import { hashPassword } from "../src/server/passwords";
import { createTeam } from "../src/server/teams";
import type { Env } from "../src/server/env";
import { app } from "../worker/index";
import { createSql } from "./helpers";

const now = "2026-12-22T15:00:00.000Z";
const today = "2026-12-22";

describe("manager and agent portals", () => {
  it("keeps team production on the manager portal and blocks a plain agent", async () => {
    const sql = createSql();
    const manager = await insertAgent(sql, { email: "mgr@example.com", passwordHash: "x", name: "Morgan Manager", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    const agent = await insertAgent(sql, { email: "agent@example.com", passwordHash: "x", name: "Avery Agent", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    await createTeam(sql, manager.id, "Portal Team", now);
    const team = await sql.get<{ id: string }>("SELECT id FROM teams");
    await sql.run("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES (?, ?, 'agent', ?)", [team?.id, agent.id, now]);

    expect(await canUseLoaPortal(sql, manager.id, false)).toBe(true);
    expect(await canUseLoaPortal(sql, agent.id, false)).toBe(false);
    await expect(requireManagerPortal(sql, agent.id, false)).rejects.toThrow(/manager portal/);
    await expect(requireManagerPortal(sql, manager.id, false)).resolves.toBeUndefined();

    const managerHome = await homeData(sql, manager.id, today, now, false);
    const agentHome = await homeData(sql, agent.id, today, now, false);
    expect(managerHome.team?.roster.length).toBeGreaterThan(0);
    expect(agentHome.team).toBeNull();

    await expect(productionFor(sql, agent.id, manager.id, "month", today, now, false)).rejects.toThrow(/downline/);
    const own = await productionFor(sql, agent.id, agent.id, "month", today, now, false);
    expect(own.you).toBe(true);
  });
});

function fakeD1(db: DatabaseSync): Env["DB"] {
  function statement(sql: string, params: unknown[]) {
    const values = params as SQLInputValue[];
    return {
      async all() { return { results: db.prepare(sql).all(...values) }; },
      async first() { return db.prepare(sql).get(...values) ?? null; },
      async run() { db.prepare(sql).run(...values); return { success: true }; },
    };
  }
  return {
    prepare(sql: string) {
      const bound = (params: unknown[]) => statement(sql, params);
      return { bind(...params: unknown[]) { return bound(params); }, all: () => bound([]).all(), first: () => bound([]).first(), run: () => bound([]).run() };
    },
  } as unknown as Env["DB"];
}

describe("manager portal API", () => {
  it("returns 403 when a plain agent requests team endpoints", async () => {
    const origin = "https://desk.example";
    const db = new DatabaseSync(":memory:");
    const store = new Map<string, string>();
    const env = {
      DB: fakeD1(db),
      SESSIONS: {
        get: async (key: string) => store.get(key) ?? null,
        put: async (key: string, value: string) => { store.set(key, value); },
        delete: async (key: string) => { store.delete(key); },
      },
      EMAIL_PROVIDER: "none",
      APP_URL: origin,
      ALLOW_FREE_TRIAL: "true",
      BILLING_MODE: "preview",
    } as unknown as Env;

    await app.request(`${origin}/api/health`, { method: "GET" }, env);
    const passwordHash = await hashPassword("DemoPass123!");
    db.prepare("INSERT INTO agents (id, email, password_hash, name, email_verified_at, subscription_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)").run("mgr", "mgr@example.com", passwordHash, "Morgan Manager", now, now, now);
    db.prepare("INSERT INTO agents (id, email, password_hash, name, email_verified_at, subscription_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)").run("agt", "agent@example.com", passwordHash, "Avery Agent", now, now, now);
    db.prepare("INSERT INTO teams (id, name, slug, app_name, agency_label, primary_color, accent_color, created_at, updated_at) VALUES ('team-1', 'Portal Team', 'portal-team', 'Palace Desk', 'Premium Palace', '#0a0a0a', '#d4af37', ?, ?)").run(now, now);
    db.prepare("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES ('team-1', 'mgr', 'manager', ?)").run(now);
    db.prepare("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES ('team-1', 'agt', 'agent', ?)").run(now);

    const login = await app.request(`${origin}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ email: "agent@example.com", password: "DemoPass123!" }),
    }, env);
    expect(login.status).toBe(200);
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const me = await app.request(`${origin}/api/me`, { headers: { Cookie: cookie } }, env);
    const body = await me.json() as { agent: { managerPortal?: boolean } };
    expect(body.agent.managerPortal).toBe(false);

    for (const path of ["/api/v2/agency-hq", "/api/v2/team", "/api/v2/leaderboard", "/api/leaderboard", "/api/agency/summary", "/api/agency/eod", "/api/agency/policies", "/api/agency/recruits", "/api/team/hierarchy", "/api/team/pipeline", "/api/v2/loa", "/api/v2/arena", "/api/pipeline?view=downline", "/api/v2/production/mgr", "/api/v2/progress/mgr"]) {
      const response = await app.request(`${origin}${path}`, { headers: { Cookie: cookie } }, env);
      expect(response.status, path).toBe(403);
    }
    const invite = await app.request(`${origin}/api/team/invites`, { method: "POST", headers: { Cookie: cookie, Origin: origin } }, env);
    expect(invite.status).toBe(403);
    const recruit = await app.request(`${origin}/api/pipeline/recruits`, { method: "POST", headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ name: "Nope" }) }, env);
    expect(recruit.status).toBe(403);

    const own = await app.request(`${origin}/api/v2/production`, { headers: { Cookie: cookie } }, env);
    expect(own.status).toBe(200);
    const personalGraph = await app.request(`${origin}/api/v2/home-production?scope=personal&period=month`, { headers: { Cookie: cookie } }, env);
    expect(personalGraph.status).toBe(200);
    const teamGraph = await app.request(`${origin}/api/v2/home-production?scope=team&period=month`, { headers: { Cookie: cookie } }, env);
    expect(teamGraph.status).toBe(403);
    const otherHats = await app.request(`${origin}/api/v2/hat-tricks?agentId=mgr`, { headers: { Cookie: cookie } }, env);
    expect(otherHats.status).toBe(403);
    const home = await app.request(`${origin}/api/v2/home`, { headers: { Cookie: cookie } }, env);
    expect(home.status).toBe(200);
    expect(((await home.json()) as { team: unknown }).team).toBeNull();

    const managerLogin = await app.request(`${origin}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ email: "mgr@example.com", password: "DemoPass123!" }),
    }, env);
    const managerCookie = (managerLogin.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const team = await app.request(`${origin}/api/v2/team`, { headers: { Cookie: managerCookie } }, env);
    expect(team.status).toBe(200);
    const managerGraph = await app.request(`${origin}/api/v2/home-production?scope=team&period=month`, { headers: { Cookie: managerCookie } }, env);
    expect(managerGraph.status).toBe(200);
    const teamBody = (await managerGraph.json()) as { scope: string; breakdown?: unknown[]; goals?: { premiumMonth: { target: number } | null } };
    expect(teamBody.scope).toBe("team");
    expect(teamBody.breakdown?.length).toBeGreaterThan(0);
    const otherProduction = await app.request(`${origin}/api/v2/production/mgr`, { headers: { Cookie: cookie } }, env);
    expect(otherProduction.status).toBe(403);
  });
});
