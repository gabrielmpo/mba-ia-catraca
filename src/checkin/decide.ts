import type { TicketStatus } from "../purchases/store.js";
import { CHECKIN_MESSAGES, type CheckInMessage } from "./messages.js";

export type CheckInTicketSnapshot = {
  event_id: string;
  status: TicketStatus;
  checked_in: boolean;
};

export type CheckInDecision =
  | { kind: "reject"; message: CheckInMessage }
  | { kind: "accept" };

/**
 * R10: first matching condition wins, in this exact order.
 * Codes are compared after trim; lookup itself is case-sensitive.
 */
export function decideCheckIn(input: {
  eventId: string;
  eventStatus: string;
  ticket: CheckInTicketSnapshot | null;
}): CheckInDecision {
  const { eventId, eventStatus, ticket } = input;

  if (!ticket || ticket.event_id !== eventId) {
    return { kind: "reject", message: CHECKIN_MESSAGES.invalid };
  }
  if (eventStatus === "cancelled") {
    return { kind: "reject", message: CHECKIN_MESSAGES.cancelledEvent };
  }
  if (ticket.status !== "confirmed") {
    return { kind: "reject", message: CHECKIN_MESSAGES.notConfirmed };
  }
  if (ticket.checked_in) {
    return { kind: "reject", message: CHECKIN_MESSAGES.alreadyUsed };
  }
  return { kind: "accept" };
}

export function normalizeCheckInCode(raw: unknown): string {
  return String(raw ?? "").trim();
}
