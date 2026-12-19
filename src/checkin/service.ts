import type { PoolClient } from "pg";
import { withTransaction } from "../db/tx.js";
import type { TicketStatus } from "../purchases/store.js";
import { decideCheckIn, normalizeCheckInCode } from "./decide.js";
import { CHECKIN_MESSAGES, type CheckInMessage } from "./messages.js";

export type CheckInResult = {
  message: CheckInMessage;
  accepted: boolean;
};

type EventLockRow = {
  id: string;
  status: string;
};

type TicketLockRow = {
  id: string;
  event_id: string;
  status: TicketStatus;
  checked_in: boolean;
};

async function lockEvent(
  client: PoolClient,
  eventId: string,
): Promise<EventLockRow | null> {
  const result = await client.query<EventLockRow>(
    `SELECT id, status
     FROM events
     WHERE id = $1
     FOR UPDATE`,
    [eventId],
  );
  return result.rows[0] ?? null;
}

async function lockTicketByCode(
  client: PoolClient,
  code: string,
): Promise<TicketLockRow | null> {
  const result = await client.query<TicketLockRow>(
    `SELECT id, event_id, status, checked_in
     FROM tickets
     WHERE code = $1
     FOR UPDATE`,
    [code],
  );
  return result.rows[0] ?? null;
}

/**
 * Validate and apply check-in for a ticket code on an owned event.
 * The event row is locked first (same order as purchase/cancel) and the
 * ticket update is conditional so concurrent double check-in cannot succeed.
 */
export async function checkInByCode(
  eventId: string,
  rawCode: unknown,
): Promise<CheckInResult> {
  const code = normalizeCheckInCode(rawCode);

  return withTransaction(async (client) => {
    const event = await lockEvent(client, eventId);
    if (!event) {
      return { message: CHECKIN_MESSAGES.invalid, accepted: false };
    }

    const ticket = code ? await lockTicketByCode(client, code) : null;
    const decision = decideCheckIn({
      eventId,
      eventStatus: event.status,
      ticket,
    });

    if (decision.kind === "reject") {
      return { message: decision.message, accepted: false };
    }

    const updated = await client.query(
      `UPDATE tickets
       SET checked_in = true
       WHERE id = $1
         AND event_id = $2
         AND status = 'confirmed'
         AND checked_in = false`,
      [ticket!.id, eventId],
    );

    if ((updated.rowCount ?? 0) === 0) {
      const current = await lockTicketByCode(client, code);
      const retry = decideCheckIn({
        eventId,
        eventStatus: event.status,
        ticket: current,
      });
      if (retry.kind === "reject") {
        return { message: retry.message, accepted: false };
      }
      return { message: CHECKIN_MESSAGES.alreadyUsed, accepted: false };
    }

    return { message: CHECKIN_MESSAGES.allowed, accepted: true };
  });
}
