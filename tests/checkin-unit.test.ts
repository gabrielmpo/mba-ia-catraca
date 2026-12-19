import { describe, expect, it } from "vitest";
import { decideCheckIn, normalizeCheckInCode } from "../src/checkin/decide.js";
import { CHECKIN_MESSAGES } from "../src/checkin/messages.js";

const EVENT_ID = "evt_checkin1";

describe("F04 check-in decision (R10)", () => {
  it("trims surrounding spaces and keeps case", () => {
    expect(normalizeCheckInCode("  ABCD2345  ")).toBe("ABCD2345");
    expect(normalizeCheckInCode("abcd2345")).toBe("abcd2345");
    expect(normalizeCheckInCode(undefined)).toBe("");
  });

  it("rejects unknown or foreign-event codes first", () => {
    expect(
      decideCheckIn({
        eventId: EVENT_ID,
        eventStatus: "published",
        ticket: null,
      }),
    ).toEqual({ kind: "reject", message: CHECKIN_MESSAGES.invalid });

    expect(
      decideCheckIn({
        eventId: EVENT_ID,
        eventStatus: "cancelled",
        ticket: {
          event_id: "evt_other01",
          status: "confirmed",
          checked_in: false,
        },
      }),
    ).toEqual({ kind: "reject", message: CHECKIN_MESSAGES.invalid });
  });

  it("rejects cancelled events before ticket status or prior check-in", () => {
    expect(
      decideCheckIn({
        eventId: EVENT_ID,
        eventStatus: "cancelled",
        ticket: {
          event_id: EVENT_ID,
          status: "pending",
          checked_in: false,
        },
      }),
    ).toEqual({ kind: "reject", message: CHECKIN_MESSAGES.cancelledEvent });

    expect(
      decideCheckIn({
        eventId: EVENT_ID,
        eventStatus: "cancelled",
        ticket: {
          event_id: EVENT_ID,
          status: "confirmed",
          checked_in: true,
        },
      }),
    ).toEqual({ kind: "reject", message: CHECKIN_MESSAGES.cancelledEvent });
  });

  it("rejects tickets that are not confirmed", () => {
    for (const status of [
      "pending",
      "declined",
      "cancelled",
      "refunded",
    ] as const) {
      expect(
        decideCheckIn({
          eventId: EVENT_ID,
          eventStatus: "published",
          ticket: { event_id: EVENT_ID, status, checked_in: false },
        }),
      ).toEqual({ kind: "reject", message: CHECKIN_MESSAGES.notConfirmed });
    }
  });

  it("rejects a confirmed ticket that was already used", () => {
    expect(
      decideCheckIn({
        eventId: EVENT_ID,
        eventStatus: "published",
        ticket: {
          event_id: EVENT_ID,
          status: "confirmed",
          checked_in: true,
        },
      }),
    ).toEqual({ kind: "reject", message: CHECKIN_MESSAGES.alreadyUsed });
  });

  it("accepts a confirmed unused ticket on a live event", () => {
    expect(
      decideCheckIn({
        eventId: EVENT_ID,
        eventStatus: "published",
        ticket: {
          event_id: EVENT_ID,
          status: "confirmed",
          checked_in: false,
        },
      }),
    ).toEqual({ kind: "accept" });
  });
});
