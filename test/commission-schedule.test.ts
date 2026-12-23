import { describe, expect, it } from "vitest";
import { scheduleQuote, scheduleRate } from "../src/domain/commissionSchedule";
import { commissionSchedule } from "../src/server/commissionSchedule";
import { insertAgent } from "../src/server/repo";
import { createSql } from "./helpers";

const now = "2026-12-22T15:00:00.000Z";

describe("commission schedule", () => {
  it("looks up a board rate and calculates commission, advance, and the monthly remainder", () => {
    const rates = [{ level: "80", rate: 70 }, { level: "85", rate: 75 }];
    expect(scheduleRate(rates, "80")).toBe(70);
    const quote = scheduleQuote({ annualPremium: 1200, rate: 70, advanceMonths: 9 });
    expect(quote.commission).toBe(840);
    expect(quote.advancePercent).toBe(75);
    expect(quote.advance).toBe(630);
    expect(quote.remaining).toBe(210);
    expect(quote.months.map((row) => row.month)).toEqual([10, 11, 12]);
    expect(quote.months.reduce((sum, row) => sum + row.amount, 0)).toBe(210);
  });

  it("loads 29 brokerage carriers and 108 products from the seeded schedule", async () => {
    const sql = createSql();
    const agent = await insertAgent(sql, { email: "sched@example.com", passwordHash: "x", name: "Casey Mora", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    const schedule = await commissionSchedule(sql, agent.id);
    const brokerage = schedule.products.filter((row) => row.division === "brokerage");
    expect(new Set(brokerage.map((row) => row.carrier)).size).toBe(29);
    expect(brokerage).toHaveLength(108);
    const express = brokerage.find((row) => row.carrier === "Transamerica" && row.product === "Express Select");
    expect(scheduleRate(express?.rates ?? [], "80")).toBe(70);
    expect(schedule.advances.Transamerica?.months).toBe(9);
    expect(schedule.products.some((row) => row.product.includes("—"))).toBe(false);
    const cica = brokerage.find((row) => row.carrier === "CICA Life" && row.product === "Final Expense - Standard");
    expect(cica).toBeTruthy();
  });
});
