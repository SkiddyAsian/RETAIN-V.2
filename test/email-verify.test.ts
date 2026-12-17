import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readConfig, type Env } from "../src/server/env";
import {
  consumeEmailVerification,
  emailVerificationActive,
  mustVerifyEmail,
  resendAccountVerification,
  sendAccountVerification,
  VERIFICATION_RESEND_LIMIT,
  VERIFICATION_TTL_MS,
  VERIFICATION_WINDOW_MS,
  verificationMessage,
  type VerificationConfig,
} from "../src/server/email-verify";
import { HttpError, getAgentByEmail, insertAgent } from "../src/server/repo";
import { DEMO_AGENT_EMAIL, LOCKED_AGENT_EMAIL, seedDemo } from "../src/server/seed";
import { createSql } from "./helpers";
import { app } from "../worker/index";

const NOW = "2026-12-17T12:00:00.000Z";
const mail: VerificationConfig = {
  emailProvider: "resend",
  emailApiKey: "re_test_key",
  emailFrom: "Palace Desk <desk@premiumpalace.example>",
  appUrl: "https://desk.example",
  ownerEmails: ["owner@example.com"],
  seedEnabled: false,
};

const MIGRATIONS = [
  "0001_init.sql",
  "0002_assistant.sql",
  "0003_teams.sql",
  "0004_comp.sql",
  "0005_sign_ins.sql",
  "0006_account_controls.sql",
  "0007_documents.sql",
  "0008_carriers.sql",
  "0009_owner_invites.sql",
  "0010_pipeline.sql",
  "0011_agency.sql",
  "0012_workspace.sql",
  "0013_platform.sql",
  "0014_v2.sql",
  "0015_custom.sql",
  "0016_thrive_comp.sql",
  "0017_advance_terms.sql",
];

type SentMail = { url: string; authorization: string | null; body: { from: string; to: string[]; subject: string; text: string; html: string } };

function installResendMock() {
  const calls: SentMail[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url !== "https://api.resend.com/emails") throw new Error(`unexpected fetch ${url}`);
    const body = JSON.parse(String(init?.body)) as SentMail["body"];
    calls.push({ url, authorization: new Headers(init?.headers).get("authorization"), body });
    return new Response(JSON.stringify({ id: "email_1" }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return {
    calls,
    restore() {
      globalThis.fetch = original;
    },
  };
}

function tokenFrom(text: string): string {
  const match = text.match(/https:\/\/\S+/);
  if (!match?.[0]) throw new Error("verification email did not include a link");
  return new URL(match[0]).searchParams.get("token") ?? "";
}

async function unverified(email: string, name = "Ada <script>") {
  const sql = createSql();
  const agent = await insertAgent(sql, {
    email,
    passwordHash: "x",
    name,
    phone: "",
    agencyName: "Premium Palace",
    subscriptionStatus: "trialing",
    trialEndsAt: null,
    emailVerifiedAt: null,
    now: NOW,
  });
  return { sql, agent };
}

describe("email verification", () => {
  it("is active only when Resend is fully configured", () => {
    expect(emailVerificationActive(mail)).toBe(true);
    expect(emailVerificationActive({ ...mail, emailProvider: "none" })).toBe(false);
    expect(emailVerificationActive({ ...mail, emailApiKey: "" })).toBe(false);
    expect(emailVerificationActive({ ...mail, emailFrom: "" })).toBe(false);
    expect(emailVerificationActive(readConfig({ EMAIL_PROVIDER: "resend", EMAIL_API_KEY: "key", EMAIL_FROM: "Desk <a@b.c>" } as Env))).toBe(true);
    expect(emailVerificationActive(readConfig({ EMAIL_PROVIDER: "none", EMAIL_API_KEY: "key", EMAIL_FROM: "Desk <a@b.c>" } as Env))).toBe(false);
    expect(emailVerificationActive(readConfig({} as Env))).toBe(false);
  });

  it("signs up through Resend, verifies a real token, and rejects a second use", async () => {
    const { sql, agent } = await unverified("ada@example.com");
    expect(agent.email_verified_at).toBeNull();
    const mock = installResendMock();
    try {
      const result = await sendAccountVerification(sql, agent, mail, NOW);
      expect(result).toBe("sent");
      expect(mock.calls).toHaveLength(1);
      const sent = mock.calls[0];
      expect(sent?.url).toBe("https://api.resend.com/emails");
      expect(sent?.authorization).toBe("Bearer re_test_key");
      expect(sent?.body.from).toBe(mail.emailFrom);
      expect(sent?.body.to).toEqual(["ada@example.com"]);
      expect(sent?.body.subject).toBe("Verify your Palace Desk email");
      expect(sent?.body.text).toContain("Premium Palace");
      expect(sent?.body.text).toContain("Palace Desk");
      expect(sent?.body.html).toContain("Premium Palace");
      expect(sent?.body.html).toContain("Palace Desk");
      expect(sent?.body.html).toContain("Ada &lt;script&gt;");
      expect(sent?.body.html).not.toContain("Ada <script>");
      const token = tokenFrom(sent?.body.text ?? "");
      expect(token.length).toBeGreaterThan(20);
      const stored = await sql.get<{ token_hash: string; expires_at: string }>("SELECT token_hash, expires_at FROM email_verifications");
      expect(stored?.token_hash).not.toBe(token);
      expect(stored?.token_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(stored?.expires_at).toBe(new Date(new Date(NOW).getTime() + VERIFICATION_TTL_MS).toISOString());
      const verified = await consumeEmailVerification(sql, token, NOW);
      expect(verified.email_verified_at).toBe(NOW);
      await expect(consumeEmailVerification(sql, token, NOW)).rejects.toBeInstanceOf(HttpError);
      await expect(consumeEmailVerification(sql, token, NOW)).rejects.toThrow(/invalid or has expired/i);
    } finally {
      mock.restore();
    }
  });

  it("rejects expired and unknown tokens without verifying the account", async () => {
    const { sql, agent } = await unverified("late@example.com", "Late");
    const mock = installResendMock();
    try {
      await sendAccountVerification(sql, agent, mail, NOW);
      const token = tokenFrom(mock.calls[0]?.body.text ?? "");
      const expiry = new Date(new Date(NOW).getTime() + VERIFICATION_TTL_MS).toISOString();
      await expect(consumeEmailVerification(sql, token, expiry)).rejects.toThrow(/invalid or has expired/i);
      await expect(consumeEmailVerification(sql, "not-a-token", NOW)).rejects.toThrow(/invalid or has expired/i);
      expect((await getAgentByEmail(sql, agent.email))?.email_verified_at).toBeNull();
    } finally {
      mock.restore();
    }
  });

  it("rate limits resend, invalidates the previous token, and allows a new one after the window", async () => {
    const { sql, agent } = await unverified("again@example.com", "Again");
    const mock = installResendMock();
    try {
      await sendAccountVerification(sql, agent, mail, NOW);
      const firstToken = tokenFrom(mock.calls[0]?.body.text ?? "");
      for (let attempt = 0; attempt < VERIFICATION_RESEND_LIMIT; attempt += 1) {
        await resendAccountVerification(sql, agent.email, mail, NOW);
      }
      await expect(resendAccountVerification(sql, agent.email, mail, NOW)).rejects.toMatchObject({ status: 429 });
      expect(mock.calls).toHaveLength(1 + VERIFICATION_RESEND_LIMIT);
      await expect(consumeEmailVerification(sql, firstToken, NOW)).rejects.toThrow(/invalid or has expired/i);
      const latest = tokenFrom(mock.calls.at(-1)?.body.text ?? "");
      const verified = await consumeEmailVerification(sql, latest, NOW);
      expect(verified.email_verified_at).toBe(NOW);
      const later = new Date(new Date(NOW).getTime() + VERIFICATION_WINDOW_MS + 1000).toISOString();
      const other = await unverified("later@example.com", "Later");
      await sendAccountVerification(other.sql, other.agent, mail, NOW);
      for (let attempt = 0; attempt < VERIFICATION_RESEND_LIMIT; attempt += 1) {
        await resendAccountVerification(other.sql, other.agent.email, mail, NOW);
      }
      await expect(resendAccountVerification(other.sql, other.agent.email, mail, NOW)).rejects.toMatchObject({ status: 429 });
      expect(await resendAccountVerification(other.sql, other.agent.email, mail, later)).toBe("sent");
      expect(await resendAccountVerification(sql, "missing@example.com", mail, NOW)).toBe("skipped");
    } finally {
      mock.restore();
    }
  });

  it("blocks unverified sign-in only while verification is active", async () => {
    const { sql, agent } = await unverified("blocked@example.com", "Blocked");
    expect(mustVerifyEmail(agent, mail)).toBe(true);
    expect(mustVerifyEmail(agent, { ...mail, emailProvider: "none" })).toBe(false);
    expect(mustVerifyEmail({ email: "owner@example.com", email_verified_at: null }, mail)).toBe(false);
    expect(mustVerifyEmail({ email: DEMO_AGENT_EMAIL, email_verified_at: null }, { ...mail, ownerEmails: [], seedEnabled: true })).toBe(false);
    expect(mustVerifyEmail({ email: LOCKED_AGENT_EMAIL, email_verified_at: null }, { ...mail, ownerEmails: [], seedEnabled: true })).toBe(true);
    const verified = await insertAgent(sql, {
      email: "ready@example.com",
      passwordHash: "x",
      name: "Ready",
      phone: "",
      agencyName: "",
      subscriptionStatus: "active",
      trialEndsAt: null,
      now: NOW,
    });
    expect(verified.email_verified_at).toBe(NOW);
    expect(mustVerifyEmail(verified, mail)).toBe(false);
    const branded = verificationMessage({ name: "Ada", url: "https://desk.example/verify-email?token=abc" });
    expect(branded.html).toContain("https://desk.example/verify-email?token=abc");
  });

  it("marks accounts that already exist, including owners, verified when the migration runs", () => {
    const db = new DatabaseSync(":memory:");
    for (const file of MIGRATIONS) db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
    const created = "2024-06-01T00:00:00.000Z";
    const insert = db.prepare("INSERT INTO agents (id, email, password_hash, name, created_at, updated_at) VALUES (?, ?, 'hash', ?, ?, ?)");
    insert.run("existing", "existing@example.com", "Existing", created, created);
    insert.run("owner", "owner@example.com", "Owner", created, created);
    insert.run("casey", DEMO_AGENT_EMAIL, "Casey", created, created);
    insert.run("jordan", LOCKED_AGENT_EMAIL, "Jordan", created, created);
    db.exec(readFileSync(new URL("../migrations/0018_email_verification.sql", import.meta.url), "utf8"));
    const rows = db.prepare("SELECT email, email_verified_at FROM agents ORDER BY email").all() as { email: string; email_verified_at: string }[];
    expect(rows.map((row) => row.email_verified_at)).toEqual([created, created, created, created]);
    db.prepare("INSERT INTO agents (id, email, password_hash, name, created_at, updated_at) VALUES ('new', 'new@example.com', 'hash', 'New', ?, ?)").run(NOW, NOW);
    const createdAfter = db.prepare("SELECT email_verified_at FROM agents WHERE email = 'new@example.com'").get() as { email_verified_at: string | null };
    expect(createdAfter.email_verified_at).toBeNull();
  });

  it("keeps seeded demo accounts verified and leaves other unverified accounts alone", async () => {
    const sql = createSql();
    const now = new Date(NOW);
    await seedDemo(sql, now);
    expect((await getAgentByEmail(sql, DEMO_AGENT_EMAIL))?.email_verified_at).toBeTruthy();
    expect((await getAgentByEmail(sql, LOCKED_AGENT_EMAIL))?.email_verified_at).toBeTruthy();
    await insertAgent(sql, {
      email: "stranger@example.com",
      passwordHash: "x",
      name: "Stranger",
      phone: "",
      agencyName: "",
      subscriptionStatus: "inactive",
      trialEndsAt: null,
      emailVerifiedAt: null,
      now: NOW,
    });
    await sql.run("UPDATE agents SET email_verified_at = NULL WHERE email = ?", [LOCKED_AGENT_EMAIL]);
    await seedDemo(sql, now);
    expect((await getAgentByEmail(sql, LOCKED_AGENT_EMAIL))?.email_verified_at).toBe(NOW);
    expect((await getAgentByEmail(sql, "stranger@example.com"))?.email_verified_at).toBeNull();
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

describe("email verification routes", () => {
  const origin = "https://desk.example";
  const db = new DatabaseSync(":memory:");
  const env = {
    DB: fakeD1(db),
    SESSIONS: memoryKv(),
    EMAIL_PROVIDER: "resend",
    EMAIL_API_KEY: "re_test_key",
    EMAIL_FROM: "Palace Desk <desk@premiumpalace.example>",
    APP_URL: origin,
    OWNER_EMAILS: "owner@example.com,newowner@example.com",
    ALLOW_FREE_TRIAL: "true",
    SEED_ENABLED: "true",
    BILLING_MODE: "preview",
  } as Env;
  const calls: SentMail[] = [];
  let originalFetch: typeof fetch;
  let passwordHash = "";

  beforeAll(async () => {
    for (const file of MIGRATIONS) db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
    const { hashPassword } = await import("../src/server/passwords");
    passwordHash = await hashPassword("DemoPass123!");
    const created = "2024-06-01T00:00:00.000Z";
    const insert = db.prepare("INSERT INTO agents (id, email, password_hash, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)");
    insert.run("existing", "existing@example.com", passwordHash, "Existing", created, created);
    insert.run("owner", "owner@example.com", passwordHash, "Owner", created, created);
    insert.run("casey", DEMO_AGENT_EMAIL, passwordHash, "Casey", created, created);
    insert.run("jordan", LOCKED_AGENT_EMAIL, passwordHash, "Jordan", created, created);
    originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url !== "https://api.resend.com/emails") throw new Error(`unexpected fetch ${url}`);
      const body = JSON.parse(String(init?.body)) as SentMail["body"];
      calls.push({ url, authorization: new Headers(init?.headers).get("authorization"), body });
      return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
    }) as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  async function post(path: string, body: unknown) {
    return app.request(`${origin}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify(body),
    }, env);
  }

  it("keeps existing accounts verified, then requires a Resend link for a new sign-up", async () => {
    const health = await app.request(`${origin}/api/health`, { method: "GET" }, env);
    expect(health.status).toBe(200);
    const verified = db.prepare("SELECT email, email_verified_at FROM agents ORDER BY email").all() as { email: string; email_verified_at: string }[];
    expect(verified.map((row) => [row.email, row.email_verified_at])).toEqual([
      [DEMO_AGENT_EMAIL, "2024-06-01T00:00:00.000Z"],
      ["existing@example.com", "2024-06-01T00:00:00.000Z"],
      [LOCKED_AGENT_EMAIL, "2024-06-01T00:00:00.000Z"],
      ["owner@example.com", "2024-06-01T00:00:00.000Z"],
    ]);

    const existingLogin = await post("/api/auth/login", { email: "existing@example.com", password: "DemoPass123!" });
    expect(existingLogin.status).toBe(200);
    expect(existingLogin.headers.get("set-cookie") ?? "").toContain("retain_session=");

    const before = calls.length;
    const signup = await post("/api/auth/signup", {
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "longpassword1",
      phone: "555",
      agencyName: "Premium Palace",
    });
    expect(signup.status).toBe(200);
    expect(signup.headers.get("set-cookie")).toBeNull();
    const created = (await signup.json()) as { verificationRequired: boolean; email: string; emailSent: boolean; agent?: unknown };
    expect(created).toMatchObject({ verificationRequired: true, email: "ada@example.com", emailSent: true });
    expect(created.agent).toBeUndefined();
    expect(calls.length).toBe(before + 1);
    expect(calls.at(-1)?.body.html).toContain("Premium Palace");
    expect(calls.at(-1)?.body.subject).toContain("Palace Desk");
    const token = tokenFrom(calls.at(-1)?.body.text ?? "");
    const stored = db.prepare("SELECT token_hash FROM email_verifications WHERE used_at IS NULL").get() as { token_hash: string };
    expect(stored.token_hash).not.toBe(token);

    const blocked = await post("/api/auth/login", { email: "ada@example.com", password: "longpassword1" });
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toMatchObject({ code: "email_unverified" });

    const verifiedLogin = await post("/api/auth/verify-email", { token });
    expect(verifiedLogin.status).toBe(200);
    expect(verifiedLogin.headers.get("set-cookie") ?? "").toContain("retain_session=");
    const session = (await verifiedLogin.json()) as { agent: { email: string } };
    expect(session.agent.email).toBe("ada@example.com");
    const replay = await post("/api/auth/verify-email", { token });
    expect(replay.status).toBe(400);
    expect(await replay.json()).toMatchObject({ error: expect.stringMatching(/invalid or has expired/i) });
    const signedIn = await post("/api/auth/login", { email: "ada@example.com", password: "longpassword1" });
    expect(signedIn.status).toBe(200);

    const invalid = await post("/api/auth/verify-email", { token: "missing-token" });
    expect(invalid.status).toBe(400);

    const second = await post("/api/auth/signup", {
      name: "Bea",
      email: "bea@example.com",
      password: "longpassword1",
      agencyName: "",
      phone: "",
    });
    expect(second.status).toBe(200);
    const expiredToken = tokenFrom(calls.at(-1)?.body.text ?? "");
    db.prepare("UPDATE email_verifications SET expires_at = ? WHERE used_at IS NULL").run("2000-01-01T00:00:00.000Z");
    const expired = await post("/api/auth/verify-email", { token: expiredToken });
    expect(expired.status).toBe(400);
    const resent = await post("/api/auth/resend-verification", { email: "bea@example.com" });
    expect(resent.status).toBe(200);
    const freshToken = tokenFrom(calls.at(-1)?.body.text ?? "");
    expect(freshToken).not.toBe(expiredToken);
    expect((await post("/api/auth/verify-email", { token: expiredToken })).status).toBe(400);
    expect((await post("/api/auth/verify-email", { token: freshToken })).status).toBe(200);

    expect((await post("/api/auth/signup", { name: "Cy", email: "cy@example.com", password: "longpassword1", phone: "", agencyName: "" })).status).toBe(200);
    for (let attempt = 0; attempt < VERIFICATION_RESEND_LIMIT; attempt += 1) {
      expect((await post("/api/auth/resend-verification", { email: "cy@example.com" })).status).toBe(200);
    }
    const limited = await post("/api/auth/resend-verification", { email: "cy@example.com" });
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ error: expect.stringMatching(/wait a few minutes/i) });
    expect((await post("/api/auth/resend-verification", { email: "nobody@example.com" })).status).toBe(200);

    db.prepare("UPDATE agents SET email_verified_at = NULL WHERE email = ?").run("owner@example.com");
    const owner = await post("/api/auth/login", { email: "owner@example.com", password: "DemoPass123!" });
    expect(owner.status).toBe(200);
    const stamped = db.prepare("SELECT email_verified_at FROM agents WHERE email = 'owner@example.com'").get() as { email_verified_at: string | null };
    expect(stamped.email_verified_at).toBeTruthy();

    const ownerSignup = await post("/api/auth/signup", {
      name: "New Owner",
      email: "newowner@example.com",
      password: "longpassword1",
      phone: "",
      agencyName: "",
    });
    expect(ownerSignup.status).toBe(200);
    const ownerBody = (await ownerSignup.json()) as { agent?: { email: string }; verificationRequired?: boolean };
    expect(ownerBody.agent?.email).toBe("newowner@example.com");
    expect(ownerBody.verificationRequired).toBeUndefined();
    expect(ownerSignup.headers.get("set-cookie") ?? "").toContain("retain_session=");

    const sentBeforeDev = calls.length;
    env.EMAIL_PROVIDER = "none";
    db.prepare("UPDATE agents SET email_verified_at = NULL WHERE email = ?").run(LOCKED_AGENT_EMAIL);
    const devLogin = await post("/api/auth/login", { email: LOCKED_AGENT_EMAIL, password: "DemoPass123!" });
    expect(devLogin.status).toBe(200);
    const devSignup = await post("/api/auth/signup", {
      name: "Dev User",
      email: "dev@example.com",
      password: "longpassword1",
      phone: "",
      agencyName: "",
    });
    expect(devSignup.status).toBe(200);
    expect(calls.length).toBe(sentBeforeDev);
    const devBody = (await devSignup.json()) as { agent?: { email: string } };
    expect(devBody.agent?.email).toBe("dev@example.com");
    expect(devSignup.headers.get("set-cookie") ?? "").toContain("retain_session=");
    const devRow = db.prepare("SELECT email_verified_at FROM agents WHERE email = 'dev@example.com'").get() as { email_verified_at: string | null };
    expect(devRow.email_verified_at).toBeTruthy();
  });
});
