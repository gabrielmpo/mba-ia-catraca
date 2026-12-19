import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadDashboardMetrics } from "../src/dashboard/metrics.js";
import { pool } from "../src/db/pool.js";
import { formatStartsAtInput } from "../src/lib/datetime.js";
import { newTicketCode, newTicketId } from "../src/lib/ids.js";
import { availableSeats } from "../src/lib/seats.js";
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
const CARD_SLOW_DECLINE = "4000000000000004";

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
    name: `Show F06 ${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    startsAt: futureStartsAt(),
    location: "Bar F06",
    capacity: "3",
    price: "100,00",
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
  buyerEmail = "parceiro.f06@example.test",
) {
  return request(app)
    .post(`/api/partner/events/${eventId}/purchases`)
    .set("X-Api-Key", PARTNER_KEY)
    .send({ buyerEmail, cardNumber });
}

async function storefrontPurchase(eventId: string, cardNumber: string) {
  return request(app)
    .post(`/events/${eventId}/purchase`)
    .set("Cookie", await participantCookie())
    .type("form")
    .send({ cardNumber });
}

async function latestStorefrontTicket(eventId: string) {
  const row = await pool.query<{ id: string; code: string }>(
    `SELECT id, code FROM tickets
     WHERE event_id = $1 AND channel = 'storefront'
     ORDER BY created_at DESC
     LIMIT 1`,
    [eventId],
  );
  return row.rows[0]!;
}

function extractDash(html: string, testId: string): string | null {
  const match = html.match(
    new RegExp(`data-testid="${testId}"[^>]*>([^<]*)<`),
  );
  return match?.[1] ?? null;
}

function expectDashboard(
  html: string,
  expected: {
    confirmed: number;
    pending: number;
    checkins: number;
    available: number;
    revenue: string;
    refunded: number;
  },
) {
  expect(extractDash(html, "dash-confirmed")).toBe(String(expected.confirmed));
  expect(extractDash(html, "dash-pending")).toBe(String(expected.pending));
  expect(extractDash(html, "dash-checkins")).toBe(String(expected.checkins));
  expect(extractDash(html, "dash-available")).toBe(String(expected.available));
  expect(extractDash(html, "dash-revenue")).toBe(expected.revenue);
  expect(extractDash(html, "dash-refunded")).toBe(String(expected.refunded));
}

async function openDashboard(cookie: string, eventId: string) {
  return request(app)
    .get(`/organizer/events/${eventId}`)
    .set("Cookie", cookie);
}

async function loadEvent(eventId: string) {
  const result = await pool.query<{
    id: string;
    organizer_id: string;
    name: string;
    starts_at: Date;
    location: string;
    capacity: number;
    price_cents: number;
    status: "draft" | "published" | "cancelled";
    created_at: Date;
  }>(
    `SELECT id, organizer_id, name, starts_at, location, capacity, price_cents, status, created_at
     FROM events WHERE id = $1`,
    [eventId],
  );
  return result.rows[0]!;
}

describe("F06 dashboard", () => {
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

  it("F06-C01 published event without sales shows zeros, capacity and R$ 0,00", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F06 C01",
      capacity: "5",
    });
    const manage = await openDashboard(cookie, id);
    expect(manage.status).toBe(200);
    expect(manage.text).toContain('data-testid="dash-confirmed"');
    expect(manage.text).toContain('data-testid="dash-pending"');
    expect(manage.text).toContain('data-testid="dash-checkins"');
    expect(manage.text).toContain('data-testid="dash-available"');
    expect(manage.text).toContain('data-testid="dash-revenue"');
    expect(manage.text).toContain('data-testid="dash-refunded"');
    expectDashboard(manage.text, {
      confirmed: 0,
      pending: 0,
      checkins: 0,
      available: 5,
      revenue: "R$ 0,00",
      refunded: 0,
    });
  });

  it("F06-C02/X14 storefront and partner sales keep historical revenue after a price change", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createPublishedEvent(cookie, {
      name: "Show F06 E1",
      capacity: "3",
      price: "100,00",
    });

    const first = await storefrontPurchase(id, CARD_APPROVE);
    expect(first.status).toBe(302);
    const firstTicket = await latestStorefrontTicket(id);
    expect(await waitForTicketStatus(firstTicket.id, "confirmed")).toBe(
      "confirmed",
    );

    const second = await partnerPurchase(
      id,
      CARD_APPROVE,
      "parceiro.e1.2@example.test",
    );
    expect(second.status).toBe(202);
    expect(await waitForTicketStatus(second.body.ticketId, "confirmed")).toBe(
      "confirmed",
    );

    const declined = await partnerPurchase(
      id,
      CARD_SLOW_DECLINE,
      "parceiro.e1.decline@example.test",
    );
    expect(declined.status).toBe(202);
    expect(await waitForTicketStatus(declined.body.ticketId, "declined")).toBe(
      "declined",
    );

    const edit = await request(app)
      .post(`/organizer/events/${id}/edit`)
      .set("Cookie", cookie)
      .type("form")
      .send({ ...payload, price: "150,00" });
    expect(edit.status).toBe(302);

    const third = await storefrontPurchase(id, CARD_APPROVE);
    expect(third.status).toBe(302);
    const thirdTicket = await latestStorefrontTicket(id);
    expect(await waitForTicketStatus(thirdTicket.id, "confirmed")).toBe(
      "confirmed",
    );

    const fourth = await partnerPurchase(
      id,
      CARD_APPROVE,
      "parceiro.e1.4@example.test",
    );
    expect(fourth.status).toBe(409);
    expect(fourth.body).toEqual({ error: "sold_out" });

    const paid = await pool.query<{ price_cents_paid: number }>(
      `SELECT price_cents_paid FROM tickets
       WHERE event_id = $1 AND status = 'confirmed'
       ORDER BY created_at`,
      [id],
    );
    expect(paid.rows.map((row) => row.price_cents_paid)).toEqual([
      10000, 10000, 15000,
    ]);

    const manage = await openDashboard(cookie, id);
    expect(manage.status).toBe(200);
    expectDashboard(manage.text, {
      confirmed: 3,
      pending: 0,
      checkins: 0,
      available: 0,
      revenue: "R$ 350,00",
      refunded: 0,
    });
  });

  it("F06-C03/X15 check-in increments Check-ins and keeps Confirmados", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F06 C03",
      capacity: "4",
    });
    const purchase = await partnerPurchase(id, CARD_APPROVE);
    expect(purchase.status).toBe(202);
    expect(await waitForTicketStatus(purchase.body.ticketId, "confirmed")).toBe(
      "confirmed",
    );

    const before = await openDashboard(cookie, id);
    expectDashboard(before.text, {
      confirmed: 1,
      pending: 0,
      checkins: 0,
      available: 3,
      revenue: "R$ 100,00",
      refunded: 0,
    });

    const checkin = await request(app)
      .post(`/organizer/events/${id}/checkin`)
      .set("Cookie", cookie)
      .type("form")
      .send({ code: purchase.body.code });
    expect(checkin.status).toBe(200);
    expect(checkin.text).toContain("Entrada liberada");

    const after = await openDashboard(cookie, id);
    expectDashboard(after.text, {
      confirmed: 1,
      pending: 0,
      checkins: 1,
      available: 3,
      revenue: "R$ 100,00",
      refunded: 0,
    });
  });

  it("F06-C04 pending purchase occupies a seat and appears in Pendentes", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F06 C04",
      capacity: "4",
    });
    const pending = await partnerPurchase(id, CARD_SLOW_APPROVE);
    expect(pending.status).toBe(202);
    await pool.query(
      "UPDATE tickets SET gateway_due_at = now() + interval '1 hour' WHERE id = $1",
      [pending.body.ticketId],
    );

    const manage = await openDashboard(cookie, id);
    expectDashboard(manage.text, {
      confirmed: 0,
      pending: 1,
      checkins: 0,
      available: 3,
      revenue: "R$ 0,00",
      refunded: 0,
    });
  });

  it("F06-C05 partner-only sales count like storefront sales", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F06 C05",
      capacity: "4",
    });
    const confirmed = await partnerPurchase(
      id,
      CARD_APPROVE,
      "parceiro.c05.ok@example.test",
    );
    expect(confirmed.status).toBe(202);
    expect(await waitForTicketStatus(confirmed.body.ticketId, "confirmed")).toBe(
      "confirmed",
    );

    const pending = await partnerPurchase(
      id,
      CARD_SLOW_APPROVE,
      "parceiro.c05.pending@example.test",
    );
    expect(pending.status).toBe(202);
    await pool.query(
      "UPDATE tickets SET gateway_due_at = now() + interval '1 hour' WHERE id = $1",
      [pending.body.ticketId],
    );

    const manage = await openDashboard(cookie, id);
    expectDashboard(manage.text, {
      confirmed: 1,
      pending: 1,
      checkins: 0,
      available: 2,
      revenue: "R$ 100,00",
      refunded: 0,
    });
  });

  it("F06-C06/C08/X16 cancelled event zeros sales metrics and counts refunds", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F06 C06",
      capacity: "4",
    });
    const confirmed = await partnerPurchase(id, CARD_APPROVE);
    expect(confirmed.status).toBe(202);
    expect(await waitForTicketStatus(confirmed.body.ticketId, "confirmed")).toBe(
      "confirmed",
    );
    const checkin = await request(app)
      .post(`/organizer/events/${id}/checkin`)
      .set("Cookie", cookie)
      .type("form")
      .send({ code: confirmed.body.code });
    expect(checkin.status).toBe(200);

    const cancel = await request(app)
      .post(`/organizer/events/${id}/cancel`)
      .set("Cookie", cookie);
    expect(cancel.status).toBe(302);

    const manage = await openDashboard(cookie, id);
    expect(manage.status).toBe(200);
    expectDashboard(manage.text, {
      confirmed: 0,
      pending: 0,
      checkins: 0,
      available: 0,
      revenue: "R$ 0,00",
      refunded: 1,
    });

    const event = await loadEvent(id);
    expect(await availableSeats(event)).toBe(0);
    const metrics = await loadDashboardMetrics(event);
    expect(metrics.available).toBe(0);
    expect(metrics.refunded).toBe(1);
    expect(metrics.revenueCents).toBe(0);
  });

  it("declined and cancelled tickets stay out of confirmed, refunded and revenue", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F06 statuses",
      capacity: "5",
    });

    const declined = await partnerPurchase(
      id,
      CARD_DECLINE,
      "parceiro.declined@example.test",
    );
    expect(declined.status).toBe(202);
    expect(await waitForTicketStatus(declined.body.ticketId, "declined")).toBe(
      "declined",
    );

    await pool.query(
      `INSERT INTO tickets (
         id, event_id, user_id, buyer_email, code, status, checked_in,
         price_cents_paid, channel
       ) VALUES ($1, $2, NULL, $3, $4, 'cancelled', false, 10000, 'partner')`,
      [newTicketId(), id, "cancelled.f06@example.test", newTicketCode()],
    );

    const manage = await openDashboard(cookie, id);
    expectDashboard(manage.text, {
      confirmed: 0,
      pending: 0,
      checkins: 0,
      available: 5,
      revenue: "R$ 0,00",
      refunded: 0,
    });
  });

  it("F06-C07/X13 organizer B cannot see dashboard metrics of organizer A (R13)", async () => {
    const cookieA = await organizerCookie("a");
    const cookieB = await organizerCookie("b");
    const { id, payload } = await createPublishedEvent(cookieA, {
      name: "Evento Secreto Painel A",
      location: "Local secreto painel",
      capacity: "4",
    });
    const purchase = await partnerPurchase(id, CARD_APPROVE);
    expect(purchase.status).toBe(202);
    expect(await waitForTicketStatus(purchase.body.ticketId, "confirmed")).toBe(
      "confirmed",
    );

    const asB = await openDashboard(cookieB, id);
    expect(asB.status).toBe(404);
    expect(asB.text).toContain("Página não encontrada");
    expect(asB.text).not.toContain(payload.name);
    expect(asB.text).not.toContain("Local secreto painel");
    expect(asB.text).not.toContain('data-testid="dash-confirmed"');
    expect(asB.text).not.toContain('data-testid="dash-revenue"');
    expect(asB.text).not.toContain("R$ 100,00");
    expect(asB.text).not.toContain(purchase.body.ticketId);
    expect(asB.text).not.toContain(String(purchase.body.code));
  });

  it("visitor is redirected to login and participant gets 403 on the dashboard page", async () => {
    const cookieA = await organizerCookie("a");
    const { id, payload } = await createPublishedEvent(cookieA, {
      name: "Show F06 Isolation",
    });

    const visitor = await request(app).get(`/organizer/events/${id}`);
    expect(visitor.status).toBe(302);
    expect(visitor.headers.location).toBe("/login");
    expect(visitor.text).not.toContain(payload.name);
    expect(visitor.text).not.toContain('data-testid="dash-confirmed"');

    const participant = await request(app)
      .get(`/organizer/events/${id}`)
      .set("Cookie", await participantCookie());
    expect(participant.status).toBe(403);
    expect(participant.text).toContain("Acesso negado");
    expect(participant.text).not.toContain(payload.name);
    expect(participant.text).not.toContain('data-testid="dash-revenue"');
  });

  it("dashboard available seats follow R05 including pending occupancy", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent(cookie, {
      name: "Show F06 R05",
      capacity: "2",
    });
    const pending = await storefrontPurchase(id, CARD_SLOW_APPROVE);
    expect(pending.status).toBe(302);
    const ticket = await latestStorefrontTicket(id);
    await pool.query(
      "UPDATE tickets SET gateway_due_at = now() + interval '1 hour' WHERE id = $1",
      [ticket.id],
    );

    const event = await loadEvent(id);
    const seats = await availableSeats(event);
    const metrics = await loadDashboardMetrics(event);
    expect(metrics.available).toBe(seats);
    expect(metrics.pending).toBe(1);
    expect(seats).toBe(1);

    const manage = await openDashboard(cookie, id);
    expect(extractDash(manage.text, "dash-available")).toBe(String(seats));
  });
});
