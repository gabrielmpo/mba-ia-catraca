import { describe, expect, it } from "vitest";
import { newTicketCode, newTicketId } from "../src/lib/ids.js";
import {
  decideGateway,
  isSixteenDigitCard,
} from "../src/purchases/gateway.js";
import { TICKET_STATUS_LABEL } from "../src/purchases/store.js";

describe("F03 unit helpers", () => {
  it("accepts exactly 16 digits and rejects spaces or other lengths", () => {
    expect(isSixteenDigitCard("4000000000000001")).toBe(true);
    expect(isSixteenDigitCard("123")).toBe(false);
    expect(isSixteenDigitCard("400000000000000")).toBe(false);
    expect(isSixteenDigitCard("4000 0000 0000 0001")).toBe(false);
    expect(isSixteenDigitCard("400000000000000a")).toBe(false);
  });

  it("maps card suffixes to gateway outcome and delay windows (R08)", () => {
    const scale = 1;
    const approvedFast = decideGateway("4000000000000001", scale);
    expect(approvedFast.outcome).toBe("approved");
    expect(approvedFast.delayMs).toBeGreaterThanOrEqual(2000);
    expect(approvedFast.delayMs).toBeLessThanOrEqual(5000);

    const declinedFast = decideGateway("4000000000000002", scale);
    expect(declinedFast.outcome).toBe("declined");
    expect(declinedFast.delayMs).toBeGreaterThanOrEqual(2000);
    expect(declinedFast.delayMs).toBeLessThanOrEqual(5000);

    const approvedSlow = decideGateway("4000000000000003", scale);
    expect(approvedSlow.outcome).toBe("approved");
    expect(approvedSlow.delayMs).toBeGreaterThanOrEqual(30000);
    expect(approvedSlow.delayMs).toBeLessThanOrEqual(40000);

    const declinedSlow = decideGateway("4000000000000004", scale);
    expect(declinedSlow.outcome).toBe("declined");
    expect(declinedSlow.delayMs).toBeGreaterThanOrEqual(30000);
    expect(declinedSlow.delayMs).toBeLessThanOrEqual(40000);

    const other = decideGateway("4000000000000005", scale);
    expect(other.outcome).toBe("declined");
    expect(other.delayMs).toBeGreaterThanOrEqual(2000);
    expect(other.delayMs).toBeLessThanOrEqual(5000);
  });

  it("scales gateway delay with GATEWAY_DELAY_SCALE", () => {
    const scaled = decideGateway("4000000000000001", 0.01);
    expect(scaled.delayMs).toBeGreaterThanOrEqual(20);
    expect(scaled.delayMs).toBeLessThanOrEqual(50);
  });

  it("allocates ticket ids and unique-looking check-in codes (R09)", () => {
    expect(newTicketId()).toMatch(/^tkt_[a-z0-9]{8}$/);
    expect(newTicketCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
  });

  it("exposes pt-BR labels for every ticket status", () => {
    expect(TICKET_STATUS_LABEL.pending).toBe("pendente");
    expect(TICKET_STATUS_LABEL.confirmed).toBe("confirmado");
    expect(TICKET_STATUS_LABEL.declined).toBe("recusado");
    expect(TICKET_STATUS_LABEL.cancelled).toBe("cancelado");
    expect(TICKET_STATUS_LABEL.refunded).toBe("estornado");
  });
});
