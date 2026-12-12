import { describe, expect, it } from "vitest";
import {
  formatMoney,
  formatPremium,
  hasPremium,
  missingPremiumLabel,
  premiumOf,
  premiumTotals,
  readPremium,
} from "../src/domain/values";

describe("premium display", () => {
  it("treats null, zero, and invalid amounts as missing and does not invent a dollar amount", () => {
    expect(hasPremium(null)).toBe(false);
    expect(hasPremium(undefined)).toBe(false);
    expect(hasPremium(0)).toBe(false);
    expect(hasPremium(-12)).toBe(false);
    expect(hasPremium(Number.NaN)).toBe(false);
    expect(hasPremium(1200)).toBe(true);
    expect(readPremium(null)).toBeNull();
    expect(readPremium(0)).toBeNull();
    expect(readPremium(1200)).toBe(1200);
    expect(premiumOf(null)).toBe(0);
    expect(formatPremium(null)).toBe("Premium not set");
    expect(formatPremium(0)).toBe("Premium not set");
    expect(formatPremium(1200)).toBe(formatMoney(1200));
    expect(formatMoney(0)).toBe("$0.00");
  });

  it("excludes missing premiums from totals and names the gap", () => {
    const totals = premiumTotals([1200, null, 0, 800, undefined]);
    expect(totals).toEqual({ premium: 2000, counted: 2, missing: 3 });
    expect(missingPremiumLabel(0)).toBeNull();
    expect(missingPremiumLabel(1)).toBe("1 policy missing premium");
    expect(missingPremiumLabel(3)).toBe("3 policies missing premium");
  });
});
