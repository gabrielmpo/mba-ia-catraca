import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { CHECKIN_MESSAGES } from "../src/checkin/messages.js";
import { pool } from "../src/db/pool.js";
import { formatStartsAtInput } from "../src/lib/datetime.js";
import { resolveDueTickets } from "../src/purchases/gateway.js";
import { cookieHeader, prepareDatabase } from "./helpers.js";

const app = createApp();

const ORGANIZER_A = {
  email: "organizador.a@catraca.local",
  password: "catraca123",
};
const ORGANIZER_B = {
  email: "organizador.b@catraca.local",
  password: "catraca123",
};
const PARTICIPANT = {
  email: "participante@catraca.local",
  password: "catraca123",
};
const PARTNER_KEY = "catraca-partner-key-dev";
const CARD_APPROVE = "4000000000000001";
const CARD_DECLINE = "4000000000000002";
const CARD_SLOW_APPROVE = "4000000000000003";

const createdEventIds: string[] = [];

async function login(email: string, password: string) {
  return request(app).post("/login").type("form").send({ email, password });
}

function futureStartsAt(daysAhead = 40): string {
  return formatStartsAtInput(
    new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000),
  );
}

async function organizerCookie(which: "a" | "b" = "a") {
  const creds = which === "a" ? ORGANIZER_A : ORGANIZER_B;
  const response = await login(creds.email, creds.password);
  return cookieHeader(response);
}

async function participantCookie() {
  const response = await login(PARTICIPANT.email, PARTICIPANT.password);
  return cookieHeader(response);
}

async function createPublishedEvent(
  cookie: string,
  overrides: Record<string, string> = {},
): Promise<{ id: string; payload: Record<string, string> }> {
  const payload = {
    name: `Show F04 ${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    startsAt: futureStartsAt(),
    location: "Bar F04",
    capacity: "8",
    price: "50,00",
    ...overrides,
  };
  const created = await request(app)
    .post("/organizer/events/new")
    .set("Cookie", cookie)
    .type("form")
    .send(payload);
  expect(created.status).toBe(302);
  const id = String(created.headers.location).split("/").pop() ?? "";
  createdEventIds.push(id);
  const published = await request(app)
    .post(`/organizer/events/${id}/publish`)
    .set("Cookie", cookie);
  expect(published.status).toBe(302);
  return { id, payload };
}

async function waitForTicketStatus(
  ticketId: string,
  expected: string,
  timeoutMs = 4000,
): Promise<string> {
  const started = Date.now();
  let status = "";
  while (Date.now() - started < timeoutMs) {
    await resolveDueTickets();
    const row = await pool.query<{ status: string }>(
      "SELECT status FROM tickets WHERE id = $1",
      [ticketId],
    );
    status = row.rows[0]?.status ?? "";
    if (status === expected) {
      return status;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return status;
}

async function partnerPurchase(
  eventId: string,
  cardNumber: string,
  buyerEmail = "parceiro.f04@example.test",
) {
  return request(app)
    .post(`/api/partner/events/${eventId}/purchases`)
    .set("X-Api-Key", PARTNER_KEY)
    .send({ buyerEmail, cardNumber });
}

async function confirmedPartnerTicket(
  eventId: string,
  cardNumber = CARD_APPROVE,
): Promise<{ ticketId: string; code: string }> {
  const purchase = await partnerPurchase(eventId, cardNumber);
  expect(purchase.status).toBe(202);
  const ticketId = String(purchase.body.ticketId);
  const code = String(purchase.body.code);
  const expected = cardNumber.endsWith("0002") ? "declined" : "confirmed";
  expect(await waitForTicketStatus(ticketId, expected)).toBe(expected);
  return { ticketId, code };
}

async function checkIn(cookie: string, eventId: string, code: string) {
  return request(app)
    .post(`/organizer/events/${eventId}/checkin`)
    .set("Cookie", cookie)
    .type("form")
    .send({ code });
}

function extractMessage(html: string): string | null {
  const match = html.match(
    /data-testid="checkin-message"[^>]*>([^<]*)</,
  );
  return match?.[1] ?? null;
}

describe("F04 check-in", () => {
  beforeAll(async () => {
    await prepareDatabase();
  });

  afterAll(async () => {
    if (createdEventIds.length > 0) {
      await pool.query("DELETE FROM tickets WHERE event_id = ANY($1)", [
        createdEventIds,
      ]);
      await pool.query("DELETE FROM events WHERE id = ANY($1)", [
        createdEventIds,
      ]);
    }
  });

  it("shows the check-in form on the owner management page", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F04 Form",
    });
    const manage = await request(app)
      .get(`/organizer/events/${id}`)
      .set("Cookie", cookie);
    expect(manage.status).toBe(200);
    expect(manage.text).toContain(`/organizer/events/${id}/checkin`);
    expect(manage.text).toContain('name="code"');
  });

  it("F04-C01/C02/C09 confirmed ticket checks in once and partner API reflects checkedIn", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F04 C01",
    });
    const ticket = await confirmedPartnerTicket(id);

    const before = await request(app)
      .get(`/api/partner/tickets/${ticket.ticketId}`)
      .set("X-Api-Key", PARTNER_KEY);
    expect(before.status).toBe(200);
    expect(before.body).toMatchObject({
      status: "confirmed",
      checkedIn: false,
      code: ticket.code,
    });

    const first = await checkIn(cookie, id, `  ${ticket.code}  `);
    expect(first.status).toBe(200);
    expect(extractMessage(first.text)).toBe(CHECKIN_MESSAGES.allowed);
    expect(first.text).toContain('data-testid="checkin-message"');

    const stored = await pool.query<{
      status: string;
      checked_in: boolean;
    }>("SELECT status, checked_in FROM tickets WHERE id = $1", [
      ticket.ticketId,
    ]);
    expect(stored.rows[0]).toEqual({ status: "confirmed", checked_in: true });

    const after = await request(app)
      .get(`/api/partner/tickets/${ticket.ticketId}`)
      .set("X-Api-Key", PARTNER_KEY);
    expect(after.status).toBe(200);
    expect(after.body.checkedIn).toBe(true);
    expect(after.body.status).toBe("confirmed");

    const second = await checkIn(cookie, id, ticket.code);
    expect(second.status).toBe(200);
    expect(extractMessage(second.text)).toBe(CHECKIN_MESSAGES.alreadyUsed);
  });

  it("F04-C03 pending and declined tickets are not confirmed", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F04 C03",
    });

    const pendingPurchase = await partnerPurchase(id, CARD_SLOW_APPROVE);
    expect(pendingPurchase.status).toBe(202);
    const pending = await checkIn(
      cookie,
      id,
      String(pendingPurchase.body.code),
    );
    expect(extractMessage(pending.text)).toBe(CHECKIN_MESSAGES.notConfirmed);
    const pendingRow = await pool.query<{
      status: string;
      checked_in: boolean;
    }>("SELECT status, checked_in FROM tickets WHERE id = $1", [
      pendingPurchase.body.ticketId,
    ]);
    expect(pendingRow.rows[0]?.checked_in).toBe(false);

    const declinedTicket = await confirmedPartnerTicket(id, CARD_DECLINE);
    const declined = await checkIn(cookie, id, declinedTicket.code);
    expect(extractMessage(declined.text)).toBe(CHECKIN_MESSAGES.notConfirmed);
    const declinedRow = await pool.query<{ checked_in: boolean }>(
      "SELECT checked_in FROM tickets WHERE id = $1",
      [declinedTicket.ticketId],
    );
    expect(declinedRow.rows[0]?.checked_in).toBe(false);
  });

  it("F04-C04/C05 unknown codes and tickets from another event are invalid", async () => {
    const cookie = await organizerCookie("a");
    const eventOne = await createPublishedEvent(cookie, {
      name: "Show F04 E1",
    });
    const eventTwo = await createPublishedEvent(cookie, {
      name: "Show F04 E2",
    });
    const otherTicket = await confirmedPartnerTicket(eventTwo.id);

    const unknown = await checkIn(cookie, eventOne.id, "ZZZZZZZZ");
    expect(unknown.status).toBe(200);
    expect(extractMessage(unknown.text)).toBe(CHECKIN_MESSAGES.invalid);

    const wrongEvent = await checkIn(cookie, eventOne.id, otherTicket.code);
    expect(extractMessage(wrongEvent.text)).toBe(CHECKIN_MESSAGES.invalid);

    const lowercase = await checkIn(
      cookie,
      eventTwo.id,
      otherTicket.code.toLowerCase(),
    );
    expect(extractMessage(lowercase.text)).toBe(CHECKIN_MESSAGES.invalid);

    const stillFree = await pool.query<{ checked_in: boolean }>(
      "SELECT checked_in FROM tickets WHERE id = $1",
      [otherTicket.ticketId],
    );
    expect(stillFree.rows[0]?.checked_in).toBe(false);
  });

  it("rejects cancelled and refunded tickets as not confirmed", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F04 Status",
    });
    const cancelledTicket = await confirmedPartnerTicket(id);
    const refundedTicket = await confirmedPartnerTicket(id);

    await pool.query("UPDATE tickets SET status = 'cancelled' WHERE id = $1", [
      cancelledTicket.ticketId,
    ]);
    await pool.query("UPDATE tickets SET status = 'refunded' WHERE id = $1", [
      refundedTicket.ticketId,
    ]);

    const cancelled = await checkIn(cookie, id, cancelledTicket.code);
    expect(extractMessage(cancelled.text)).toBe(CHECKIN_MESSAGES.notConfirmed);
    const refunded = await checkIn(cookie, id, refundedTicket.code);
    expect(extractMessage(refunded.text)).toBe(CHECKIN_MESSAGES.notConfirmed);
  });

  it("F04-C08 cancelled event rejects an otherwise valid code", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F04 Cancelled",
    });
    const ticket = await confirmedPartnerTicket(id);
    await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [
      id,
    ]);

    const response = await checkIn(cookie, id, ticket.code);
    expect(response.status).toBe(200);
    expect(extractMessage(response.text)).toBe(
      CHECKIN_MESSAGES.cancelledEvent,
    );
    const row = await pool.query<{ checked_in: boolean }>(
      "SELECT checked_in FROM tickets WHERE id = $1",
      [ticket.ticketId],
    );
    expect(row.rows[0]?.checked_in).toBe(false);
  });

  it("F04-C06 organizer B cannot check in on organizer A event (R13)", async () => {
    const cookieA = await organizerCookie("a");
    const cookieB = await organizerCookie("b");
    const { id, payload } = await createPublishedEvent(cookieA, {
      name: "Evento Secreto Checkin A",
      location: "Local secreto checkin",
    });
    const ticket = await confirmedPartnerTicket(id);

    const response = await checkIn(cookieB, id, ticket.code);
    expect(response.status).toBe(404);
    expect(response.text).toContain("Página não encontrada");
    expect(response.text).not.toContain(payload.name);
    expect(response.text).not.toContain("Local secreto checkin");
    expect(response.text).not.toContain(ticket.code);
    expect(response.text).not.toContain(ticket.ticketId);
    expect(response.text).not.toContain(CHECKIN_MESSAGES.allowed);

    const row = await pool.query<{ checked_in: boolean }>(
      "SELECT checked_in FROM tickets WHERE id = $1",
      [ticket.ticketId],
    );
    expect(row.rows[0]?.checked_in).toBe(false);
  });

  it("F04-C07 visitor and participant cannot POST check-in", async () => {
    const cookieA = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookieA, {
      name: "Show F04 Isolation",
    });
    const ticket = await confirmedPartnerTicket(id);

    const visitor = await request(app)
      .post(`/organizer/events/${id}/checkin`)
      .type("form")
      .send({ code: ticket.code });
    expect(visitor.status).toBe(302);
    expect(visitor.headers.location).toBe("/login");

    const participant = await request(app)
      .post(`/organizer/events/${id}/checkin`)
      .set("Cookie", await participantCookie())
      .type("form")
      .send({ code: ticket.code });
    expect(participant.status).toBe(403);
    expect(participant.text).toContain("Acesso negado");
    expect(participant.text).not.toContain(ticket.code);

    const row = await pool.query<{ checked_in: boolean }>(
      "SELECT checked_in FROM tickets WHERE id = $1",
      [ticket.ticketId],
    );
    expect(row.rows[0]?.checked_in).toBe(false);
  });

  it("accepts a confirmed storefront ticket", async () => {
    const cookieA = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookieA, {
      name: "Show F04 Storefront",
    });
    const participant = await participantCookie();
    const purchase = await request(app)
      .post(`/events/${id}/purchase`)
      .set("Cookie", participant)
      .type("form")
      .send({ cardNumber: CARD_APPROVE });
    expect(purchase.status).toBe(302);

    const ticket = await pool.query<{ id: string; code: string }>(
      "SELECT id, code FROM tickets WHERE event_id = $1 AND channel = 'storefront'",
      [id],
    );
    expect(ticket.rows[0]).toBeTruthy();
    expect(await waitForTicketStatus(ticket.rows[0]!.id, "confirmed")).toBe(
      "confirmed",
    );

    const response = await checkIn(cookieA, id, ticket.rows[0]!.code);
    expect(extractMessage(response.text)).toBe(CHECKIN_MESSAGES.allowed);
  });

  it("concurrent double check-in lets only one request succeed", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F04 Concurrent",
    });
    const ticket = await confirmedPartnerTicket(id);

    const [first, second] = await Promise.all([
      checkIn(cookie, id, ticket.code),
      checkIn(cookie, id, ticket.code),
    ]);
    const messages = [
      extractMessage(first.text),
      extractMessage(second.text),
    ].sort();
    expect(messages).toEqual(
      [CHECKIN_MESSAGES.allowed, CHECKIN_MESSAGES.alreadyUsed].sort(),
    );

    const row = await pool.query<{
      status: string;
      checked_in: boolean;
    }>("SELECT status, checked_in FROM tickets WHERE id = $1", [
      ticket.ticketId,
    ]);
    expect(row.rows[0]).toEqual({ status: "confirmed", checked_in: true });
  });
});
