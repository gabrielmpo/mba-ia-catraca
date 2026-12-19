import { describe, expect, it } from "vitest";
import { formatDashboardRevenue } from "../src/dashboard/format.js";
import { toDashboardView } from "../src/dashboard/present.js";

describe("F06 dashboard helpers", () => {
  it("formats revenue as R$ with pt-BR thousands and cents (R12)", () => {
    expect(formatDashboardRevenue(0)).toBe("R$ 0,00");
    expect(formatDashboardRevenue(35000)).toBe("R$ 350,00");
    expect(formatDashboardRevenue(123456)).toBe("R$ 1.234,56");
    expect(formatDashboardRevenue(100)).toBe("R$ 1,00");
  });

  it("does not use a non-breaking space in the revenue label", () => {
    const formatted = formatDashboardRevenue(35000);
    expect(formatted.includes("\u00a0")).toBe(false);
    expect(formatted.includes("\u202f")).toBe(false);
  });

  it("exposes formatted revenue on the dashboard view", () => {
    const view = toDashboardView({
      confirmed: 3,
      pending: 0,
      checkins: 1,
      available: 0,
      revenueCents: 35000,
      refunded: 0,
    });
    expect(view.revenueDisplay).toBe("R$ 350,00");
    expect(view.confirmed).toBe(3);
    expect(view.checkins).toBe(1);
  });
});
