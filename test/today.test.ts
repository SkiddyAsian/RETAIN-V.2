import { describe, expect, it } from "vitest";
import { todayCards, todayClear, todayHeadline, type TodayWork } from "../src/domain/today";

const clear: TodayWork = {
  atRisk: 0,
  underwriting: 0,
  followUpsDue: 0,
  chargebacksThisMonth: 0,
  chargebackRisk: { level: "low", count: 0, amount: 0 },
  approvedStale: 0,
  latePayouts: 0,
};

describe("today panel", () => {
  it("uses plain English and has no em dash", () => {
    const busy: TodayWork = { ...clear, atRisk: 2, underwriting: 1, followUpsDue: 3, chargebacksThisMonth: 1, approvedStale: 1 };
    const copy = [todayHeadline(clear), todayHeadline(busy), ...todayCards(busy).flatMap((card) => [card.label, card.detail])].join(" ");
    expect(copy).not.toMatch(/[—–]/);
    expect(todayClear(clear)).toBe(true);
    expect(todayHeadline(clear)).toBe("Nothing needs attention today. Your book is clear.");
    expect(todayCards(busy).map((card) => card.id)).toEqual(["lapses", "chargebacks", "underwriting", "followups"]);
    expect(todayCards(busy)[0]?.detail).toBe("Call these clients today");
  });
});
