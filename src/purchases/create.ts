import type { PoolClient } from "pg";
import { isValidEmail, normalizeEmail } from "../auth/users.js";
import { withTransaction } from "../db/tx.js";
import { newTicketCode, newTicketId } from "../lib/ids.js";
import { occupiedSeats } from "../lib/seats.js";
import { decideGateway, isSixteenDigitCard } from "./gateway.js";

export type PurchaseChannel = "storefront" | "partner";

export type CreatePurchaseInput = {
  eventId: string;
  buyerEmail: string;
  cardNumber: string;
  userId: string | null;
  channel: PurchaseChannel;
};

export type CreatedTicket = {
  id: string;
  code: string;
  status: "pending";
};

export type CreatePurchaseResult =
  | { ok: true; ticket: CreatedTicket }
  | {
      ok: false;
      error: "invalid_request" | "event_not_available" | "sold_out";
    };

type EventLockRow = {
  id: string;
  capacity: number;
  price_cents: number;
  status: string;
};

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: string }).code === "23505"
  );
}

async function insertPendingTicket(
  client: PoolClient,
  input: {
    eventId: string;
    userId: string | null;
    buyerEmail: string;
    priceCentsPaid: number;
    channel: PurchaseChannel;
    outcome: string;
    dueAt: Date;
  },
): Promise<CreatedTicket> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const id = newTicketId();
    const code = newTicketCode();
    await client.query("SAVEPOINT ticket_insert");
    try {
      await client.query(
        `INSERT INTO tickets (
           id, event_id, user_id, buyer_email, code, status, checked_in,
           price_cents_paid, channel, gateway_outcome, gateway_due_at
         ) VALUES (
           $1, $2, $3, $4, $5, 'pending', false,
           $6, $7, $8, $9
         )`,
        [
          id,
          input.eventId,
          input.userId,
          input.buyerEmail,
          code,
          input.priceCentsPaid,
          input.channel,
          input.outcome,
          input.dueAt.toISOString(),
        ],
      );
      await client.query("RELEASE SAVEPOINT ticket_insert");
      return { id, code, status: "pending" };
    } catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT ticket_insert");
      if (isUniqueViolation(error)) {
        continue;
      }
      throw error;
    }
  }
  throw new Error("Could not allocate a unique ticket id or code");
}

/**
 * Single purchase service for storefront and partner API.
 * Refusal order: invalid body/card → event unavailable → sold out.
 * R07: transaction + SELECT ... FOR UPDATE on the events row.
 */
export async function createPurchase(
  input: CreatePurchaseInput,
): Promise<CreatePurchaseResult> {
  const buyerEmail = normalizeEmail(input.buyerEmail);
  const cardNumber = input.cardNumber;

  if (!isValidEmail(buyerEmail) || !isSixteenDigitCard(cardNumber)) {
    return { ok: false, error: "invalid_request" };
  }
  if (input.channel === "storefront" && !input.userId) {
    return { ok: false, error: "invalid_request" };
  }
  if (input.channel === "partner" && input.userId) {
    return { ok: false, error: "invalid_request" };
  }

  const decision = decideGateway(cardNumber);
  const dueAt = new Date(Date.now() + decision.delayMs);

  return withTransaction(async (client) => {
    const locked = await client.query<EventLockRow>(
      `SELECT *
       FROM events
       WHERE id = $1
       FOR UPDATE`,
      [input.eventId],
    );
    const event = locked.rows[0];
    if (!event || event.status !== "published") {
      return { ok: false, error: "event_not_available" };
    }

    const occupied = await occupiedSeats(event.id, client);
    if (occupied >= event.capacity) {
      return { ok: false, error: "sold_out" };
    }

    const ticket = await insertPendingTicket(client, {
      eventId: event.id,
      userId: input.channel === "storefront" ? input.userId : null,
      buyerEmail,
      priceCentsPaid: event.price_cents,
      channel: input.channel,
      outcome: decision.outcome,
      dueAt,
    });
    return { ok: true, ticket };
  });
}
