import { isPlatformOwner } from "./admin";
import { sendEmail } from "./providers";
import { HttpError, getAgent, getAgentByEmail, type AgentRow } from "./repo";
import type { Sql } from "./sql";

export const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
export const VERIFICATION_WINDOW_MS = 15 * 60 * 1000;
/** Successful resend calls allowed in the window, on top of the sign-up email. */
export const VERIFICATION_RESEND_LIMIT = 3;

const INVALID_LINK = "This verification link is invalid or has expired. Request a new one from the sign-in page.";
const RESEND_LIMITED = "Wait a few minutes before sending another verification email.";
const SEND_FAILED = "The verification email could not be sent. Try again in a few minutes.";

export type VerificationConfig = {
  emailProvider: string;
  emailApiKey: string;
  emailFrom: string;
  appUrl: string;
  ownerEmails: string[];
  seedEnabled?: boolean;
};

export function emailVerificationActive(config: {
  emailProvider: string;
  emailApiKey: string;
  emailFrom: string;
}): boolean {
  return config.emailProvider === "resend" && Boolean(config.emailApiKey) && Boolean(config.emailFrom);
}

export function mustVerifyEmail(
  agent: { email: string; email_verified_at?: string | null },
  config: VerificationConfig,
): boolean {
  if (!emailVerificationActive(config)) return false;
  if (isPlatformOwner(agent.email, { ownerEmails: config.ownerEmails, seedEnabled: Boolean(config.seedEnabled) })) return false;
  return !agent.email_verified_at;
}

export function verificationMessage(input: { name: string; url: string }): { subject: string; text: string; html: string } {
  const name = input.name.trim() || "there";
  const subject = "Verify your Palace Desk email";
  const text = [
    "Premium Palace",
    "",
    `Hi ${name},`,
    "",
    "Confirm your email to finish creating your Palace Desk account.",
    "",
    `Verify your email: ${input.url}`,
    "",
    "This link expires in 24 hours. If you did not create an account, you can ignore this email.",
  ].join("\n");
  const safeName = escapeHtml(name);
  const safeUrl = escapeHtml(input.url);
  const html = `<!doctype html>
<html>
<body style="margin:0;background:#f3efe6;color:#0a0a0a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3efe6;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e6dcc6;">
        <tr><td style="background:#0a0a0a;padding:28px 32px;">
          <p style="margin:0;font-family:Georgia,serif;letter-spacing:0.18em;text-transform:uppercase;font-size:11px;color:#d4af37;">Premium Palace</p>
          <h1 style="margin:8px 0 0;font-family:Georgia,serif;font-weight:normal;font-size:28px;color:#f5f5f5;">Palace Desk</h1>
        </td></tr>
        <tr><td style="padding:32px;font-family:Georgia,serif;">
          <p style="margin:0 0 12px;font-size:16px;">Hi ${safeName},</p>
          <p style="margin:0 0 24px;font-size:16px;line-height:1.5;">Confirm your email to finish creating your Palace Desk account. This link expires in 24 hours.</p>
          <a href="${safeUrl}" style="display:inline-block;background:#d4af37;color:#0a0a0a;text-decoration:none;padding:12px 20px;font-family:sans-serif;font-size:14px;font-weight:600;">Verify email</a>
          <p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#5c564c;">If the button does not work, paste this link into your browser:<br><span style="word-break:break-all;">${safeUrl}</span></p>
          <p style="margin:24px 0 0;font-size:13px;color:#5c564c;">If you did not create a Palace Desk account, you can ignore this email.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
  return { subject, text, html };
}

export async function markEmailVerified(sql: Sql, agentId: string, now: string): Promise<void> {
  await sql.run("UPDATE agents SET email_verified_at = ?, updated_at = ? WHERE id = ? AND email_verified_at IS NULL", [
    now,
    now,
    agentId,
  ]);
}

export async function sendAccountVerification(
  sql: Sql,
  agent: { id: string; email: string; name: string },
  config: VerificationConfig,
  now: string,
): Promise<"sent" | "logged"> {
  const token = await issueEmailVerification(sql, agent.id, now);
  const url = `${config.appUrl.replace(/\/$/, "")}/verify-email?token=${encodeURIComponent(token)}`;
  const message = verificationMessage({ name: agent.name, url });
  try {
    return await sendEmail({
      provider: config.emailProvider,
      apiKey: config.emailApiKey,
      from: config.emailFrom,
      to: agent.email,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  } catch (error) {
    console.error(error);
    throw new HttpError(SEND_FAILED, 502);
  }
}

export async function resendAccountVerification(
  sql: Sql,
  email: string,
  config: VerificationConfig,
  now: string,
): Promise<"sent" | "skipped"> {
  const agent = await getAgentByEmail(sql, email);
  if (!agent || agent.email_verified_at || !mustVerifyEmail(agent, config)) return "skipped";
  const recent = await recentVerificationCount(sql, agent.id, now);
  if (recent >= VERIFICATION_RESEND_LIMIT + 1) throw new HttpError(RESEND_LIMITED, 429);
  const result = await sendAccountVerification(sql, agent, config, now);
  return result === "sent" ? "sent" : "skipped";
}

export async function consumeEmailVerification(sql: Sql, token: string, now: string): Promise<AgentRow> {
  const trimmed = token.trim();
  if (!trimmed) throw new HttpError(INVALID_LINK, 400);
  const row = await sql.get<{ id: string; agent_id: string; expires_at: string; used_at: string | null }>(
    "SELECT id, agent_id, expires_at, used_at FROM email_verifications WHERE token_hash = ?",
    [await sha256(trimmed)],
  );
  if (!row || row.used_at || row.expires_at <= now) throw new HttpError(INVALID_LINK, 400);
  await markEmailVerified(sql, row.agent_id, now);
  await sql.run("UPDATE email_verifications SET used_at = ? WHERE agent_id = ? AND used_at IS NULL", [now, row.agent_id]);
  const agent = await getAgent(sql, row.agent_id);
  if (!agent) throw new HttpError(INVALID_LINK, 400);
  return agent;
}

async function issueEmailVerification(sql: Sql, agentId: string, now: string): Promise<string> {
  await sql.run("UPDATE email_verifications SET used_at = ? WHERE agent_id = ? AND used_at IS NULL", [now, agentId]);
  const token = [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const expiresAt = new Date(new Date(now).getTime() + VERIFICATION_TTL_MS).toISOString();
  await sql.run(
    "INSERT INTO email_verifications (id, agent_id, token_hash, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
    [crypto.randomUUID(), agentId, await sha256(token), expiresAt, now],
  );
  return token;
}

async function recentVerificationCount(sql: Sql, agentId: string, now: string): Promise<number> {
  const since = new Date(new Date(now).getTime() - VERIFICATION_WINDOW_MS).toISOString();
  const row = await sql.get<{ n: number | bigint }>(
    "SELECT COUNT(*) AS n FROM email_verifications WHERE agent_id = ? AND created_at > ?",
    [agentId, since],
  );
  return Number(row?.n ?? 0);
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
