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

export function newSessionId(): string {
  return randomBytes(32).toString("hex");
}
