import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";

export type SeatEvent = {
  id: string;
  capacity: number;
  status: string;
};

type Queryable = Pick<PoolClient, "query">;

/** Occupied seats (R05): tickets pending + confirmed. */
export async function occupiedSeats(
  eventId: string,
  db: Queryable = pool,
): Promise<number> {
  const result = await db.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count
     FROM tickets
     WHERE event_id = $1
       AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return result.rows[0]?.count ?? 0;
}

/**
 * Available seats (R05): 0 when the event is cancelled,
 * otherwise capacity - occupied.
 */
export async function availableSeats(
  event: SeatEvent,
  db: Queryable = pool,
): Promise<number> {
  if (event.status === "cancelled") {
    return 0;
  }
  const occupied = await occupiedSeats(event.id, db);
  return Math.max(0, event.capacity - occupied);
}
