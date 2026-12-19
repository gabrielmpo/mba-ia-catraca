import { pool } from "../db/pool.js";

export type TicketStatus =
  | "pending"
  | "confirmed"
  | "declined"
  | "cancelled"
  | "refunded";

export type TicketRecord = {
  id: string;
  event_id: string;
  user_id: string | null;
  buyer_email: string;
  code: string;
  status: TicketStatus;
  checked_in: boolean;
  price_cents_paid: number;
  channel: "storefront" | "partner";
  gateway_outcome: string | null;
  gateway_due_at: Date | null;
  created_at: Date;
};

export type ParticipantTicketRow = {
  id: string;
  event_id: string;
  event_name: string;
  code: string;
  status: TicketStatus;
};

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  pending: "pendente",
  confirmed: "confirmado",
  declined: "recusado",
  cancelled: "cancelado",
  refunded: "estornado",
};

export async function findTicketById(
  ticketId: string,
): Promise<TicketRecord | null> {
  const result = await pool.query<TicketRecord>(
    `SELECT id, event_id, user_id, buyer_email, code, status, checked_in,
            price_cents_paid, channel, gateway_outcome, gateway_due_at, created_at
     FROM tickets
     WHERE id = $1`,
    [ticketId],
  );
  return result.rows[0] ?? null;
}

export async function listTicketsForUser(
  userId: string,
): Promise<ParticipantTicketRow[]> {
  const result = await pool.query<ParticipantTicketRow>(
    `SELECT t.id, t.event_id, e.name AS event_name, t.code, t.status
     FROM tickets t
     JOIN events e ON e.id = t.event_id
     WHERE t.user_id = $1
     ORDER BY t.created_at DESC, t.id DESC`,
    [userId],
  );
  return result.rows;
}
