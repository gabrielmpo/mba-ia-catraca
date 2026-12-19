import { pool } from "../db/pool.js";

export type SeatEvent = {
  id: string;
  capacity: number;
  status: string;
};

/** Occupied seats (R05): tickets pending + confirmed. */
export async function occupiedSeats(eventId: string): Promise<number> {
  const result = await pool.query<{ count: number }>(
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
export async function availableSeats(event: SeatEvent): Promise<number> {
  if (event.status === "cancelled") {
    return 0;
  }
  const occupied = await occupiedSeats(event.id);
  return Math.max(0, event.capacity - occupied);
}
