import type { PoolClient } from "pg";
import { withTransaction } from "../db/tx.js";
import { lockOwnedEvent } from "../events/store.js";
import type { EventRecord, EventStatus } from "../events/types.js";
import type { TicketStatus } from "../purchases/store.js";

export type CancelEventResult =
  | { ok: true; event: EventRecord }
  | { ok: false; reason: "missing" }
  | { ok: false; reason: "not_published"; event: EventRecord }
  | { ok: false; reason: "already_cancelled"; event: EventRecord };

type Queryable = Pick<PoolClient, "query">;

export function cancellationRejection(
  status: EventStatus,
): "already_cancelled" | "not_published" | null {
  if (status === "cancelled") {
    return "already_cancelled";
  }
  if (status !== "published") {
    return "not_published";
  }
  return null;
}

export function ticketStatusAfterEventCancel(
  status: TicketStatus,
): TicketStatus {
  if (status === "pending") {
    return "cancelled";
  }
  if (status === "confirmed") {
    return "refunded";
  }
  return status;
}

const EVENT_COLUMNS = `
  id, organizer_id, name, starts_at, location, capacity, price_cents, status, created_at
`;

function mapEvent(row: EventRecord): EventRecord {
  return {
    ...row,
    starts_at: new Date(row.starts_at),
    created_at: new Date(row.created_at),
  };
}

async function markEventCancelled(
  client: Queryable,
  eventId: string,
): Promise<EventRecord> {
  const result = await client.query<EventRecord>(
    `UPDATE events
     SET status = 'cancelled'
     WHERE id = $1 AND status = 'published'
     RETURNING ${EVENT_COLUMNS}`,
    [eventId],
  );
  return mapEvent(result.rows[0]!);
}

/**
 * Irreversible event cancellation (R11).
 * Locks the event row, then in the same transaction:
 * pending → cancelled, confirmed → refunded. Declined tickets stay declined.
 */
export async function cancelPublishedEvent(
  eventId: string,
  organizerId: string,
): Promise<CancelEventResult> {
  return withTransaction(async (client) => {
    const locked = await lockOwnedEvent(client, eventId, organizerId);
    if (!locked) {
      return { ok: false, reason: "missing" };
    }
    const rejection = cancellationRejection(locked.status);
    if (rejection === "already_cancelled") {
      return { ok: false, reason: "already_cancelled", event: locked };
    }
    if (rejection === "not_published") {
      return { ok: false, reason: "not_published", event: locked };
    }

    const cancelled = await markEventCancelled(client, locked.id);
    await client.query(
      `UPDATE tickets
       SET status = 'cancelled'
       WHERE event_id = $1 AND status = 'pending'`,
      [locked.id],
    );
    await client.query(
      `UPDATE tickets
       SET status = 'refunded'
       WHERE event_id = $1 AND status = 'confirmed'`,
      [locked.id],
    );
    return { ok: true, event: cancelled };
  });
}
