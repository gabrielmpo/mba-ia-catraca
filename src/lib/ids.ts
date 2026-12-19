import { randomBytes } from "node:crypto";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

function randomSuffix(length: number): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return out;
}

export function newUserId(): string {
  return `usr_${randomSuffix(8)}`;
}

export function newEventId(): string {
  return `evt_${randomSuffix(8)}`;
}

export function newTicketId(): string {
  return `tkt_${randomSuffix(8)}`;
}

const TICKET_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Check-in code: 8 characters from [A-HJ-NP-Z2-9] (R09). */
export function newTicketCode(): string {
  const bytes = randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i += 1) {
    out += TICKET_CODE_ALPHABET[bytes[i]! % TICKET_CODE_ALPHABET.length];
  }
  return out;
}

export function newSessionId(): string {
  return randomBytes(32).toString("hex");
}
