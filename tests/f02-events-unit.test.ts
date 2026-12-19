import { describe, expect, it } from "vitest";
import {
  formatStartsAtApi,
  formatStartsAtInput,
  isStrictlyFuture,
  parseStartsAt,
} from "../src/lib/datetime.js";
import {
  formatPriceBRL,
  parsePriceToCents,
} from "../src/lib/money.js";
import { newEventId } from "../src/lib/ids.js";
import {
  parseCapacity,
  rejectCapacityBelowOccupied,
  validateEventInput,
} from "../src/events/validate.js";

describe("F02 unit helpers", () => {
  it("parses datetime-local as -03:00 and rejects invalid calendars", () => {
    const parsed = parseStartsAt("2027-01-16T20:00");
    expect(parsed).not.toBeNull();
    expect(formatStartsAtApi(parsed!)).toBe("2027-01-16T20:00:00-03:00");
    expect(formatStartsAtInput(parsed!)).toBe("2027-01-16T20:00");
    expect(parseStartsAt("2027-02-31T20:00")).toBeNull();
    expect(parseStartsAt("ontem")).toBeNull();
  });

  it("treats startsAt equal to now as not strictly future (R01)", () => {
    const now = new Date("2026-12-19T15:00:00.000Z");
    expect(isStrictlyFuture(now, now)).toBe(false);
    expect(isStrictlyFuture(new Date(now.getTime() + 1000), now)).toBe(true);
    expect(isStrictlyFuture(new Date(now.getTime() - 1000), now)).toBe(false);
  });

  it("parses prices in reais with comma or dot and rejects zero", () => {
    expect(parsePriceToCents("100,00")).toBe(10000);
    expect(parsePriceToCents("100.00")).toBe(10000);
    expect(parsePriceToCents("100")).toBe(10000);
    expect(parsePriceToCents("0")).toBeNull();
    expect(parsePriceToCents("0,00")).toBeNull();
    expect(parsePriceToCents("-10")).toBeNull();
    expect(formatPriceBRL(10000)).toMatch(/100,00/);
  });

  it("accepts capacity integers >= 1 and rejects 0", () => {
    expect(parseCapacity("2")).toBe(2);
    expect(parseCapacity("0")).toBeNull();
    expect(parseCapacity("1.5")).toBeNull();
    expect(parseCapacity("-1")).toBeNull();
  });

  it("rejects capacity below occupied seats (R03)", () => {
    expect(rejectCapacityBelowOccupied(1, 2)).toMatch(/ocupadas/);
    expect(rejectCapacityBelowOccupied(2, 2)).toBeNull();
    expect(rejectCapacityBelowOccupied(3, 2)).toBeNull();
  });

  it("validates a complete future event payload", () => {
    const future = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000);
    const startsAt = formatStartsAtInput(future);
    const ok = validateEventInput({
      name: "Show",
      startsAt,
      location: "Bar",
      capacity: "2",
      price: "100,00",
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data.priceCents).toBe(10000);
      expect(ok.data.capacity).toBe(2);
    }
  });

  it("allocates event ids as evt_ plus 8 characters", () => {
    expect(newEventId()).toMatch(/^evt_[a-z0-9]{8}$/);
  });
});
