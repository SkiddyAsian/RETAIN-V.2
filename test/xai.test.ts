import { describe, expect, it } from "vitest";
import { cannedAssistantReply } from "../src/domain/assistant";
import { answerAgent } from "../src/server/assistant";
import { publicConfig, readConfig, type Env } from "../src/server/env";
import { chatWithTools, draftWithLlm } from "../src/server/providers";
import { insertAgent } from "../src/server/repo";
import { createSql } from "./helpers";

const facts = {
  firstName: "Elena",
  agentName: "Casey",
  carrier: "Northstar",
  phone: "555-010-0140",
  graceDate: "January 2",
};

function xaiEnv(extra: Partial<Env> = {}): Env {
  return { LLM_PROVIDER: "xai", ...extra } as Env;
}

describe("xAI provider", () => {
  it("defaults xAI to grok-3-mini on api.x.ai and prefers XAI_API_KEY", () => {
    const fromXai = readConfig(xaiEnv({ XAI_API_KEY: " xai-secret ", LLM_API_KEY: "llm-secret", LLM_PROVIDER: "XAI" }));
    expect(fromXai.llmProvider).toBe("xai");
    expect(fromXai.llmApiKey).toBe("xai-secret");
    expect(fromXai.llmModel).toBe("grok-3-mini");
    expect(fromXai.llmBaseUrl).toBe("https://api.x.ai");
    expect(publicConfig(fromXai)).toMatchObject({ llmConfigured: true, llmProvider: "xai" });

    const fallback = readConfig(xaiEnv({ LLM_API_KEY: "llm-secret" }));
    expect(fallback.llmApiKey).toBe("llm-secret");

    const overridden = readConfig(xaiEnv({ XAI_API_KEY: "xai-secret", LLM_MODEL: "grok-4", LLM_BASE_URL: "https://api.x.ai/custom/" }));
    expect(overridden.llmModel).toBe("grok-4");
    expect(overridden.llmBaseUrl).toBe("https://api.x.ai/custom");

    const openai = readConfig({ LLM_PROVIDER: "openai", XAI_API_KEY: "xai-secret", LLM_API_KEY: "oa-secret" } as Env);
    expect(openai.llmApiKey).toBe("oa-secret");
    expect(openai.llmModel).toBe("gpt-4o-mini");
    expect(openai.llmBaseUrl).toBe("https://api.openai.com");
  });

  it("calls the xAI chat completions API for drafts and assistant tools", async () => {
    const calls: { url: string; authorization: string | null; body: { model: string; messages: unknown[]; tools?: unknown[] } }[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const body = JSON.parse(String(init?.body)) as (typeof calls)[number]["body"];
      calls.push({ url, authorization: new Headers(init?.headers).get("authorization"), body });
      if (body.tools) {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: "Elena is at risk.", tool_calls: [{ id: "call_1", function: { name: "search_policies", arguments: "{\"query\":\"Elena\"}" } }] } }],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "Hi Elena, your Northstar policy needs a call. Reply STOP to opt out." } }] }),
        { status: 200 },
      );
    }) as typeof fetch;

    try {
      const config = readConfig(xaiEnv({ XAI_API_KEY: "xai-secret" }));
      const draft = await draftWithLlm({
        provider: config.llmProvider,
        apiKey: config.llmApiKey,
        model: config.llmModel,
        baseUrl: config.llmBaseUrl,
        kind: "potential",
        tone: "friendly",
        facts,
      });
      expect(draft.source).toBe("llm");
      expect(draft.text).toContain("Elena");
      expect(draft.text).toContain("Reply STOP to opt out.");

      const turn = await chatWithTools({
        provider: config.llmProvider,
        apiKey: config.llmApiKey,
        model: "",
        baseUrl: "",
        messages: [
          { role: "system", content: "You are Palace Coach." },
          { role: "user", content: "Who is at risk?" },
        ],
        tools: [{ name: "search_policies", description: "Search this book", parameters: { type: "object", properties: { query: { type: "string" } } } }],
      });
      expect(turn.content).toBe("Elena is at risk.");
      expect(turn.toolCalls).toEqual([{ id: "call_1", name: "search_policies", arguments: { query: "Elena" } }]);

      expect(calls.map((call) => call.url)).toEqual([
        "https://api.x.ai/v1/chat/completions",
        "https://api.x.ai/v1/chat/completions",
      ]);
      expect(calls.every((call) => call.authorization === "Bearer xai-secret")).toBe(true);
      expect(calls[0]?.body.model).toBe("grok-3-mini");
      expect(calls[1]?.body.model).toBe("grok-3-mini");
      expect(calls[1]?.body.tools).toEqual([
        {
          type: "function",
          function: {
            name: "search_policies",
            description: "Search this book",
            parameters: { type: "object", properties: { query: { type: "string" } } },
          },
        },
      ]);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("falls back when XAI_API_KEY is empty and does not call xAI", async () => {
    let called = false;
    const original = globalThis.fetch;
    globalThis.fetch = (async () => {
      called = true;
      return new Response("nope", { status: 500 });
    }) as typeof fetch;
    try {
      const config = readConfig(xaiEnv());
      expect(config.llmApiKey).toBe("");
      expect(config.llmModel).toBe("grok-3-mini");
      expect(config.llmBaseUrl).toBe("https://api.x.ai");
      const published = publicConfig(config);
      expect(published.llmConfigured).toBe(false);
      expect(published.llmProvider).toBe("template");

      const draft = await draftWithLlm({
        provider: config.llmProvider,
        apiKey: config.llmApiKey,
        model: config.llmModel,
        baseUrl: config.llmBaseUrl,
        kind: "lapsed",
        tone: "firm",
        facts,
      });
      expect(draft.source).toBe("template");
      expect(draft.text).toContain("Elena");
      expect(draft.text).toContain("Reply STOP to opt out.");
      expect(called).toBe(false);

      const sql = createSql();
      const agent = await insertAgent(sql, {
        email: "casey@example.com",
        passwordHash: "x",
        name: "Casey",
        phone: "",
        agencyName: "Premium Palace",
        subscriptionStatus: "active",
        trialEndsAt: null,
        now: "2026-12-17T12:00:00.000Z",
      });
      const answer = await answerAgent({
        sql,
        agent,
        text: "How does this work?",
        now: "2026-12-17T12:00:00.000Z",
        configured: published.llmConfigured,
        graceWarningDays: 7,
      });
      expect(answer.messages.at(-1)?.body).toBe(cannedAssistantReply("How does this work?"));
      expect(answer.messages.at(-1)?.body).toMatch(/not configured/i);
      expect(called).toBe(false);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("uses the template when the xAI request fails", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => new Response("unavailable", { status: 503 })) as typeof fetch;
    try {
      const draft = await draftWithLlm({
        provider: "xai",
        apiKey: "xai-secret",
        model: "grok-3-mini",
        baseUrl: "https://api.x.ai",
        kind: "potential",
        tone: "friendly",
        facts,
      });
      expect(draft.source).toBe("template");
      expect(draft.text).toContain("Reply STOP to opt out.");
    } finally {
      globalThis.fetch = original;
    }
  });
});
