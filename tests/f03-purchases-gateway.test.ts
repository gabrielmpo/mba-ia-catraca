import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { formatStartsAtInput } from "../src/lib/datetime.js";
import { occupiedSeats } from "../src/lib/seats.js";
import { resolveDueTickets } from "../src/purchases/gateway.js";
import { cookieHeader, prepareDatabase } from "./helpers.js";

const app = createApp();

const ORGANIZER_A = {
  email: "organizador.a@catraca.local",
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
const CARD_SLOW_DECLINE = "4000000000000004";

const createdEventIds: string[] = [];
const createdUserEmails: string[] = [];

async function login(email: string, password: string) {
  return request(app).post("/login").type("form").send({ email, password });
}

function futureStartsAt(daysAhead = 40): string {
  return formatStartsAtInput(
    new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000),
  );
}

async function organizerCookie() {
  const response = await login(ORGANIZER_A.email, ORGANIZER_A.password);
  return cookieHeader(response);
}

async function participantCookie() {
  const response = await login(PARTICIPANT.email, PARTICIPANT.password);
  return cookieHeader(response);
}

async function createPublishedEvent(
  overrides: Record<string, string> = {},
): Promise<{ id: string; payload: Record<string, string> }> {
  const cookie = await organizerCookie();
  const payload = {
    name: `Show F03 ${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    startsAt: futureStartsAt(),
    location: "Bar F03",
    capacity: "5",
    price: "80,00",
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
  body: Record<string, string>,
  key: string | null = PARTNER_KEY,
) {
  const req = request(app)
    .post(`/api/partner/events/${eventId}/purchases`)
    .send(body);
  if (key !== null) {
    req.set("X-Api-Key", key);
  }
  return req;
}

describe("F03 purchases gateway", () => {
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
    if (createdUserEmails.length > 0) {
      await pool.query("DELETE FROM users WHERE email = ANY($1)", [
        createdUserEmails,
      ]);
    }
  });

  it("F03-C01/C02/C16 storefront purchase occupies a seat immediately and confirms", async () => {
    const { id, payload } = await createPublishedEvent({
      name: "Show F03 C01",
      capacity: "2",
    });
    const cookie = await participantCookie();

    const before = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", PARTNER_KEY);
    const listedBefore = before.body.find(
      (event: { id: string }) => event.id === id,
    );
    expect(listedBefore.availableSeats).toBe(2);

    const purchase = await request(app)
      .post(`/events/${id}/purchase`)
      .set("Cookie", cookie)
      .type("form")
      .send({ cardNumber: CARD_APPROVE });
    expect(purchase.status).toBe(302);
    expect(purchase.headers.location).toBe("/my-tickets");

    const pending = await pool.query<{
      id: string;
      status: string;
      price_cents_paid: number;
      user_id: string;
      code: string;
    }>(
      `SELECT id, status, price_cents_paid, user_id, code
       FROM tickets WHERE event_id = $1`,
      [id],
    );
    expect(pending.rows).toHaveLength(1);
    expect(pending.rows[0]?.status).toBe("pending");
    expect(pending.rows[0]?.price_cents_paid).toBe(8000);
    expect(pending.rows[0]?.user_id).toBe("usr_part0001");
    expect(pending.rows[0]?.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(await occupiedSeats(id)).toBe(1);

    const afterPending = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", PARTNER_KEY);
    const listedPending = afterPending.body.find(
      (event: { id: string }) => event.id === id,
    );
    expect(listedPending.availableSeats).toBe(1);

    const myTicketsPending = await request(app)
      .get("/my-tickets")
      .set("Cookie", cookie);
    expect(myTicketsPending.status).toBe(200);
    expect(myTicketsPending.text).toContain('data-testid="ticket-row"');
    expect(myTicketsPending.text).toContain(payload.name);
    expect(myTicketsPending.text).toContain("pendente");
    expect(myTicketsPending.text).toContain(pending.rows[0]!.code);

    const confirmed = await waitForTicketStatus(
      pending.rows[0]!.id,
      "confirmed",
    );
    expect(confirmed).toBe("confirmed");

    const myTickets = await request(app)
      .get("/my-tickets")
      .set("Cookie", cookie);
    expect(myTickets.text).toContain("confirmado");
    expect(myTickets.text).toContain(pending.rows[0]!.code);
  });

  it("F03-C03 invalid card is rejected and creates no ticket", async () => {
    const { id } = await createPublishedEvent({ name: "Show F03 C03" });
    const cookie = await participantCookie();
    const before = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM tickets WHERE event_id = $1",
      [id],
    );

    const storefront = await request(app)
      .post(`/events/${id}/purchase`)
      .set("Cookie", cookie)
      .type("form")
      .send({ cardNumber: "123" });
    expect(storefront.status).toBe(400);
    expect(storefront.text).toContain('data-testid="form-error"');

    const api = await partnerPurchase(id, {
      buyerEmail: "buyer@example.test",
      cardNumber: "123",
    });
    expect(api.status).toBe(422);
    expect(api.body).toEqual({ error: "invalid_request" });

    const spaced = await partnerPurchase(id, {
      buyerEmail: "buyer@example.test",
      cardNumber: "4000 0000 0000 0001",
    });
    expect(spaced.status).toBe(422);

    const after = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM tickets WHERE event_id = $1",
      [id],
    );
    expect(after.rows[0]?.count).toBe(before.rows[0]?.count);
  });

  it("F03-C04 sold out event shows UI message and API 409", async () => {
    const { id } = await createPublishedEvent({
      name: "Show F03 C04",
      capacity: "1",
    });
    const first = await partnerPurchase(id, {
      buyerEmail: "buyer@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(first.status).toBe(202);

    const cookie = await participantCookie();
    const storefront = await request(app)
      .post(`/events/${id}/purchase`)
      .set("Cookie", cookie)
      .type("form")
      .send({ cardNumber: CARD_APPROVE });
    expect(storefront.status).toBe(409);
    expect(storefront.text).toContain("Ingressos esgotados");

    const detail = await request(app).get(`/events/${id}`);
    expect(detail.text).toContain("Ingressos esgotados");

    const api = await partnerPurchase(id, {
      buyerEmail: "other@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(api.status).toBe(409);
    expect(api.body).toEqual({ error: "sold_out" });
  });

  it("F03-C05 30 concurrent purchases on capacity 5 yield 5x202 and 25x409", async () => {
    for (let round = 0; round < 2; round += 1) {
      const { id } = await createPublishedEvent({
        name: `Show F03 C05 r${round}`,
        capacity: "5",
      });
      const responses = await Promise.all(
        Array.from({ length: 30 }, (_, index) =>
          partnerPurchase(id, {
            buyerEmail: `burst${round}-${index}@example.test`,
            cardNumber: CARD_APPROVE,
          }),
        ),
      );
      const statuses = responses.map((response) => response.status);
      expect(statuses.filter((status) => status === 500)).toEqual([]);
      expect(statuses.filter((status) => status === 202)).toHaveLength(5);
      expect(statuses.filter((status) => status === 409)).toHaveLength(25);
      expect(await occupiedSeats(id)).toBe(5);
      const tickets = await pool.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count FROM tickets
         WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
        [id],
      );
      expect(tickets.rows[0]?.count).toBe(5);
    }
  });

  it("F03-C07/C08/C06/C09 partner gateway suffixes resolve as specified", async () => {
    const { id } = await createPublishedEvent({
      name: "Show F03 gateway",
      capacity: "10",
    });

    const approve = await partnerPurchase(id, {
      buyerEmail: "ok@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(approve.status).toBe(202);
    expect(approve.body.status).toBe("pending");
    expect(approve.body.ticketId).toMatch(/^tkt_[a-z0-9]{8}$/);
    expect(approve.body.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(await waitForTicketStatus(approve.body.ticketId, "confirmed")).toBe(
      "confirmed",
    );

    const decline = await partnerPurchase(id, {
      buyerEmail: "no@example.test",
      cardNumber: CARD_DECLINE,
    });
    expect(decline.status).toBe(202);
    expect(await waitForTicketStatus(decline.body.ticketId, "declined")).toBe(
      "declined",
    );
    const occupiedAfterDecline = await occupiedSeats(id);
    expect(occupiedAfterDecline).toBe(1);

    const slowDecline = await partnerPurchase(id, {
      buyerEmail: "slow-no@example.test",
      cardNumber: CARD_SLOW_DECLINE,
    });
    expect(slowDecline.status).toBe(202);
    const slowDeclineRow = await pool.query<{ status: string }>(
      "SELECT status FROM tickets WHERE id = $1",
      [slowDecline.body.ticketId],
    );
    expect(slowDeclineRow.rows[0]?.status).toBe("pending");
    expect(
      await waitForTicketStatus(slowDecline.body.ticketId, "declined", 4000),
    ).toBe("declined");

    const slowApprove = await partnerPurchase(id, {
      buyerEmail: "slow-ok@example.test",
      cardNumber: CARD_SLOW_APPROVE,
    });
    expect(slowApprove.status).toBe(202);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await resolveDueTickets();
    const stillPending = await pool.query<{ status: string }>(
      "SELECT status FROM tickets WHERE id = $1",
      [slowApprove.body.ticketId],
    );
    expect(stillPending.rows[0]?.status).toBe("pending");
    expect(
      await waitForTicketStatus(slowApprove.body.ticketId, "confirmed", 4000),
    ).toBe("confirmed");
  });

  it("F03-C10 another participant does not see the first participant ticket", async () => {
    const { id, payload } = await createPublishedEvent({
      name: "Show F03 C10",
    });
    const cookie = await participantCookie();
    await request(app)
      .post(`/events/${id}/purchase`)
      .set("Cookie", cookie)
      .type("form")
      .send({ cardNumber: CARD_APPROVE });

    const email = `outro.participante.${Date.now()}@example.test`;
    createdUserEmails.push(email);
    const register = await request(app).post("/register").type("form").send({
      name: "Outro Participante",
      email,
      password: "senha-forte",
    });
    const otherTickets = await request(app)
      .get("/my-tickets")
      .set("Cookie", cookieHeader(register));
    expect(otherTickets.status).toBe(200);
    expect(otherTickets.text).not.toContain(payload.name);
    expect(otherTickets.text).not.toContain('data-testid="ticket-row"');
  });

  it("F03-C11 price snapshot survives a later event price change (R03)", async () => {
    const cookieOrg = await organizerCookie();
    const { id, payload } = await createPublishedEvent({
      name: "Show F03 C11",
      price: "80,00",
    });
    const first = await partnerPurchase(id, {
      buyerEmail: "price1@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(first.status).toBe(202);

    const edit = await request(app)
      .post(`/organizer/events/${id}/edit`)
      .set("Cookie", cookieOrg)
      .type("form")
      .send({ ...payload, price: "150,00" });
    expect(edit.status).toBe(302);

    const firstTicket = await pool.query<{ price_cents_paid: number }>(
      "SELECT price_cents_paid FROM tickets WHERE id = $1",
      [first.body.ticketId],
    );
    expect(firstTicket.rows[0]?.price_cents_paid).toBe(8000);

    const second = await partnerPurchase(id, {
      buyerEmail: "price2@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(second.status).toBe(202);
    const secondTicket = await pool.query<{ price_cents_paid: number }>(
      "SELECT price_cents_paid FROM tickets WHERE id = $1",
      [second.body.ticketId],
    );
    expect(secondTicket.rows[0]?.price_cents_paid).toBe(15000);
  });

  it("F03-C12 purchase and ticket routes require a valid API key", async () => {
    const { id } = await createPublishedEvent({ name: "Show F03 C12" });
    const missingPost = await partnerPurchase(
      id,
      { buyerEmail: "buyer@example.test", cardNumber: CARD_APPROVE },
      null,
    );
    expect(missingPost.status).toBe(401);
    expect(missingPost.body).toEqual({ error: "unauthorized" });

    const invalidPost = await partnerPurchase(
      id,
      { buyerEmail: "buyer@example.test", cardNumber: CARD_APPROVE },
      "wrong-key",
    );
    expect(invalidPost.status).toBe(401);
    expect(invalidPost.body).toEqual({ error: "unauthorized" });

    const missingGet = await request(app).get("/api/partner/tickets/tkt_missing");
    expect(missingGet.status).toBe(401);
    expect(missingGet.body).toEqual({ error: "unauthorized" });

    const invalidGet = await request(app)
      .get("/api/partner/tickets/tkt_missing")
      .set("X-Api-Key", "wrong-key");
    expect(invalidGet.status).toBe(401);
    expect(invalidGet.body).toEqual({ error: "unauthorized" });
  });

  it("F03-C13 partner errors follow invalid_request, then event_not_available", async () => {
    const cookie = await organizerCookie();
    const draftPayload = {
      name: "Rascunho F03 C13",
      startsAt: futureStartsAt(),
      location: "Bar",
      capacity: "2",
      price: "50,00",
    };
    const draft = await request(app)
      .post("/organizer/events/new")
      .set("Cookie", cookie)
      .type("form")
      .send(draftPayload);
    const draftId = String(draft.headers.location).split("/").pop() ?? "";
    createdEventIds.push(draftId);

    const invalidEmail = await partnerPurchase(draftId, {
      buyerEmail: "nao-e-email",
      cardNumber: CARD_APPROVE,
    });
    expect(invalidEmail.status).toBe(422);
    expect(invalidEmail.body).toEqual({ error: "invalid_request" });

    const draftPurchase = await partnerPurchase(draftId, {
      buyerEmail: "buyer@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(draftPurchase.status).toBe(404);
    expect(draftPurchase.body).toEqual({ error: "event_not_available" });

    const missing = await partnerPurchase("evt_missing1", {
      buyerEmail: "buyer@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: "event_not_available" });

    const storefrontDraft = await request(app)
      .post(`/events/${draftId}/purchase`)
      .set("Cookie", await participantCookie())
      .type("form")
      .send({ cardNumber: CARD_APPROVE });
    expect(storefrontDraft.status).toBe(404);
  });

  it("F03-C14 GET ticket returns the contracted shape or ticket_not_found", async () => {
    const { id } = await createPublishedEvent({ name: "Show F03 C14" });
    const created = await partnerPurchase(id, {
      buyerEmail: "lookup@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(created.status).toBe(202);

    const found = await request(app)
      .get(`/api/partner/tickets/${created.body.ticketId}`)
      .set("X-Api-Key", PARTNER_KEY);
    expect(found.status).toBe(200);
    expect(Object.keys(found.body).sort()).toEqual(
      ["checkedIn", "code", "eventId", "status", "ticketId"].sort(),
    );
    expect(found.body).toMatchObject({
      ticketId: created.body.ticketId,
      code: created.body.code,
      eventId: id,
      status: "pending",
      checkedIn: false,
    });
    expect(typeof found.body.checkedIn).toBe("boolean");

    const missing = await request(app)
      .get("/api/partner/tickets/tkt_missing")
      .set("X-Api-Key", PARTNER_KEY);
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: "ticket_not_found" });
  });

  it("F03-C15 visitor purchase redirects to login and creates no ticket", async () => {
    const { id } = await createPublishedEvent({ name: "Show F03 C15" });
    const before = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM tickets WHERE event_id = $1",
      [id],
    );
    const response = await request(app)
      .post(`/events/${id}/purchase`)
      .type("form")
      .send({ cardNumber: CARD_APPROVE });
    expect(response.status).toBe(302);
    expect(response.headers.location).toBe("/login");
    const after = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM tickets WHERE event_id = $1",
      [id],
    );
    expect(after.rows[0]?.count).toBe(before.rows[0]?.count);
  });

  it("visitor and organizer cannot open Meus ingressos; partner tickets stay off the page", async () => {
    const visitor = await request(app).get("/my-tickets");
    expect(visitor.status).toBe(302);
    expect(visitor.headers.location).toBe("/login");

    const organizer = await request(app)
      .get("/my-tickets")
      .set("Cookie", await organizerCookie());
    expect(organizer.status).toBe(403);

    const { id, payload } = await createPublishedEvent({
      name: "Show F03 partner hidden",
    });
    const partner = await partnerPurchase(id, {
      buyerEmail: "participante@catraca.local",
      cardNumber: CARD_APPROVE,
    });
    expect(partner.status).toBe(202);

    const myTickets = await request(app)
      .get("/my-tickets")
      .set("Cookie", await participantCookie());
    expect(myTickets.text).not.toContain(payload.name);
    expect(myTickets.text).not.toContain(partner.body.code);
  });

  it("late gateway response does not change a ticket that is no longer pending", async () => {
    const { id } = await createPublishedEvent({
      name: "Show F03 late gateway",
    });
    const created = await partnerPurchase(id, {
      buyerEmail: "late@example.test",
      cardNumber: CARD_APPROVE,
    });
    await pool.query(
      "UPDATE tickets SET status = 'cancelled' WHERE id = $1",
      [created.body.ticketId],
    );
    await pool.query(
      "UPDATE tickets SET gateway_due_at = now() - interval '1 second' WHERE id = $1",
      [created.body.ticketId],
    );
    await resolveDueTickets();
    const row = await pool.query<{ status: string }>(
      "SELECT status FROM tickets WHERE id = $1",
      [created.body.ticketId],
    );
    expect(row.rows[0]?.status).toBe("cancelled");
  });

  it("increasing capacity after sell-out reopens purchase (X04)", async () => {
    const cookieOrg = await organizerCookie();
    const { id, payload } = await createPublishedEvent({
      name: "Show F03 X04",
      capacity: "1",
    });
    const first = await partnerPurchase(id, {
      buyerEmail: "x04a@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(first.status).toBe(202);

    const soldOut = await partnerPurchase(id, {
      buyerEmail: "x04b@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(soldOut.status).toBe(409);

    const increase = await request(app)
      .post(`/organizer/events/${id}/edit`)
      .set("Cookie", cookieOrg)
      .type("form")
      .send({ ...payload, capacity: "2" });
    expect(increase.status).toBe(302);

    const reopened = await partnerPurchase(id, {
      buyerEmail: "x04c@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(reopened.status).toBe(202);
  });
});
