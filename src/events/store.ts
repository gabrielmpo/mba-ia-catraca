import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { newEventId } from "../lib/ids.js";
import type { EventRecord, ParsedEventInput } from "./types.js";

const EVENT_COLUMNS = `
  id, organizer_id, name, starts_at, location, capacity, price_cents, status, created_at
`;

type Queryable = Pick<PoolClient, "query">;

function mapEvent(row: EventRecord): EventRecord {
  return {
    ...row,
    starts_at: new Date(row.starts_at),
    created_at: new Date(row.created_at),
  };
}

export async function listOrganizerEvents(
  organizerId: string,
): Promise<EventRecord[]> {
  const result = await pool.query<EventRecord>(
    `SELECT ${EVENT_COLUMNS}
     FROM events
     WHERE organizer_id = $1
     ORDER BY starts_at ASC, created_at ASC`,
    [organizerId],
  );
  return result.rows.map(mapEvent);
}

export async function listPublishedEvents(): Promise<EventRecord[]> {
  const result = await pool.query<EventRecord>(
    `SELECT ${EVENT_COLUMNS}
     FROM events
     WHERE status = 'published'
     ORDER BY starts_at ASC, created_at ASC`,
  );
  return result.rows.map(mapEvent);
}

export async function findEventById(id: string): Promise<EventRecord | null> {
  const result = await pool.query<EventRecord>(
    `SELECT ${EVENT_COLUMNS}
     FROM events
     WHERE id = $1`,
    [id],
  );
  const row = result.rows[0];
  return row ? mapEvent(row) : null;
}

export async function findPublishedEventById(
  id: string,
): Promise<EventRecord | null> {
  const result = await pool.query<EventRecord>(
    `SELECT ${EVENT_COLUMNS}
     FROM events
     WHERE id = $1 AND status = 'published'`,
    [id],
  );
  const row = result.rows[0];
  return row ? mapEvent(row) : null;
}

/** R13: event must exist and belong to the session organizer. */
export async function findOwnedEvent(
  id: string,
  organizerId: string,
): Promise<EventRecord | null> {
  const result = await pool.query<EventRecord>(
    `SELECT ${EVENT_COLUMNS}
     FROM events
     WHERE id = $1 AND organizer_id = $2`,
    [id, organizerId],
  );
  const row = result.rows[0];
  return row ? mapEvent(row) : null;
}

export async function lockOwnedEvent(
  client: Queryable,
  id: string,
  organizerId: string,
): Promise<EventRecord | null> {
  const result = await client.query<EventRecord>(
    `SELECT ${EVENT_COLUMNS}
     FROM events
     WHERE id = $1 AND organizer_id = $2
     FOR UPDATE`,
    [id, organizerId],
  );
  const row = result.rows[0];
  return row ? mapEvent(row) : null;
}

export async function insertDraftEvent(
  organizerId: string,
  input: ParsedEventInput,
): Promise<EventRecord> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const id = newEventId();
    try {
      const result = await pool.query<EventRecord>(
        `INSERT INTO events (
           id, organizer_id, name, starts_at, location, capacity, price_cents, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft')
         RETURNING ${EVENT_COLUMNS}`,
        [
          id,
          organizerId,
          input.name,
          input.startsAt.toISOString(),
          input.location,
          input.capacity,
          input.priceCents,
        ],
      );
      return mapEvent(result.rows[0]!);
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code: string }).code === "23505"
      ) {
        continue;
      }
      throw error;
    }
  }
  throw new Error("Could not allocate a unique event id");
}

export async function updateEvent(
  client: Queryable,
  id: string,
  input: ParsedEventInput,
): Promise<EventRecord> {
  const result = await client.query<EventRecord>(
    `UPDATE events
     SET name = $2,
         starts_at = $3,
         location = $4,
         capacity = $5,
         price_cents = $6
     WHERE id = $1
     RETURNING ${EVENT_COLUMNS}`,
    [
      id,
      input.name,
      input.startsAt.toISOString(),
      input.location,
      input.capacity,
      input.priceCents,
    ],
  );
  return mapEvent(result.rows[0]!);
}

export async function publishEvent(
  client: Queryable,
  id: string,
): Promise<EventRecord> {
  const result = await client.query<EventRecord>(
    `UPDATE events
     SET status = 'published'
     WHERE id = $1 AND status = 'draft'
     RETURNING ${EVENT_COLUMNS}`,
    [id],
  );
  if (result.rows[0]) {
    return mapEvent(result.rows[0]);
  }
  const current = await client.query<EventRecord>(
    `SELECT ${EVENT_COLUMNS} FROM events WHERE id = $1`,
    [id],
  );
  return mapEvent(current.rows[0]!);
}
