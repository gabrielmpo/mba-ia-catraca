import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { availableSeats } from "../lib/seats.js";
import type { EventRecord } from "../events/types.js";

type Queryable = Pick<PoolClient, "query">;

export type DashboardMetrics = {
  confirmed: number;
  pending: number;
  checkins: number;
  available: number;
  revenueCents: number;
  refunded: number;
};

type TicketAggregateRow = {
  confirmed: number;
  pending: number;
  checkins: number;
  refunded: number;
  revenue_cents: number;
};

/**
 * Event dashboard metrics (R12).
 * Confirmed includes checked-in tickets. Revenue sums price_cents_paid
 * of confirmed tickets only (R03). Declined, cancelled and refunded
 * tickets do not contribute to revenue. Available seats use R05.
 */
export async function loadDashboardMetrics(
  event: EventRecord,
  db: Queryable = pool,
): Promise<DashboardMetrics> {
  const result = await db.query<TicketAggregateRow>(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
       COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
       COUNT(*) FILTER (
         WHERE status = 'confirmed' AND checked_in = true
       )::int AS checkins,
       COUNT(*) FILTER (WHERE status = 'refunded')::int AS refunded,
       COALESCE(
         SUM(price_cents_paid) FILTER (WHERE status = 'confirmed'),
         0
       )::int AS revenue_cents
     FROM tickets
     WHERE event_id = $1`,
    [event.id],
  );

  const row = result.rows[0];
  return {
    confirmed: row?.confirmed ?? 0,
    pending: row?.pending ?? 0,
    checkins: row?.checkins ?? 0,
    available: await availableSeats(event, db),
    revenueCents: row?.revenue_cents ?? 0,
    refunded: row?.refunded ?? 0,
  };
}
