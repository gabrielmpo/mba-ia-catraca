import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { formatStartsAtInput } from "../src/lib/datetime.js";
import { availableSeats, occupiedSeats } from "../src/lib/seats.js";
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

async function createDraft(
  cookie: string,
  overrides: Record<string, string> = {},
): Promise<{ id: string; payload: Record<string, string> }> {
  const payload = {
    name: `Show F05 ${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    startsAt: futureStartsAt(),
    location: "Bar F05",
    capacity: "4",
    price: "90,00",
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
  return { id, payload };
}

async function createPublishedEvent(
  overrides: Record<string, string> = {},
): Promise<{ id: string; payload: Record<string, string> }> {
  const cookie = await organizerCookie("a");
  const draft = await createDraft(cookie, overrides);
  const published = await request(app)
    .post(`/organizer/events/${draft.id}/publish`)
    .set("Cookie", cookie);
  expect(published.status).toBe(302);
  return draft;
}

async function partnerPurchase(
  eventId: string,
  body: Record<string, string>,
) {
  return request(app)
    .post(`/api/partner/events/${eventId}/purchases`)
    .set("X-Api-Key", PARTNER_KEY)
    .send(body);
}

async function partnerTicket(ticketId: string) {
  return request(app)
    .get(`/api/partner/tickets/${ticketId}`)
    .set("X-Api-Key", PARTNER_KEY);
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

describe("F05 cancellation", () => {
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

  it("F05-C01..C06/C10 cancels a published event, refunds confirmed, cancels pending and hides the event", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createPublishedEvent({
      name: "Show F05 C01",
      capacity: "4",
    });

    const manageBefore = await request(app)
      .get(`/organizer/events/${id}`)
      .set("Cookie", cookie);
    expect(manageBefore.status).toBe(200);
    expect(manageBefore.text).toContain(`/organizer/events/${id}/cancel`);
    expect(manageBefore.text).toContain("Cancelar evento");

    const pendingPurchase = await partnerPurchase(id, {
      buyerEmail: "t5@example.test",
      cardNumber: CARD_SLOW_APPROVE,
    });
    expect(pendingPurchase.status).toBe(202);
    const t5 = pendingPurchase.body.ticketId as string;

    const confirmedPurchase = await partnerPurchase(id, {
      buyerEmail: "t6@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(confirmedPurchase.status).toBe(202);
    const t6 = confirmedPurchase.body.ticketId as string;
    expect(await waitForTicketStatus(t6, "confirmed")).toBe("confirmed");

    await pool.query(
      "UPDATE tickets SET gateway_due_at = now() + interval '1 hour' WHERE id = $1",
      [t5],
    );
    const t5Before = await partnerTicket(t5);
    expect(t5Before.body.status).toBe("pending");

    const cancel = await request(app)
      .post(`/organizer/events/${id}/cancel`)
      .set("Cookie", cookie);
    expect(cancel.status).toBe(302);
    expect(cancel.headers.location).toBe(`/organizer/events/${id}`);

    const eventRow = await pool.query<{ status: string }>(
      "SELECT status FROM events WHERE id = $1",
      [id],
    );
    expect(eventRow.rows[0]?.status).toBe("cancelled");

    const home = await request(app).get("/");
    expect(home.text).not.toContain(payload.name);
    expect(home.text).not.toContain(id);

    const detail = await request(app).get(`/events/${id}`);
    expect(detail.status).toBe(404);

    const api = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", PARTNER_KEY);
    expect(api.body.find((event: { id: string }) => event.id === id)).toBeUndefined();

    const purchaseAfter = await partnerPurchase(id, {
      buyerEmail: "late-buyer@example.test",
      cardNumber: CARD_APPROVE,
    });
    expect(purchaseAfter.status).toBe(404);
    expect(purchaseAfter.body).toEqual({ error: "event_not_available" });

    const t6After = await partnerTicket(t6);
    const t5After = await partnerTicket(t5);
    expect(t6After.status).toBe(200);
    expect(t6After.body.status).toBe("refunded");
    expect(t5After.body.status).toBe("cancelled");

    const event = await pool.query<{
      id: string;
      capacity: number;
      status: string;
    }>("SELECT id, capacity, status FROM events WHERE id = $1", [id]);
    expect(await availableSeats(event.rows[0]!)).toBe(0);
    expect(await occupiedSeats(id)).toBe(0);

    const manage = await request(app)
      .get(`/organizer/events/${id}`)
      .set("Cookie", cookie);
    expect(manage.status).toBe(200);
    expect(manage.text).toContain("Cancelado");
    expect(manage.text).toContain(payload.name);
    expect(manage.text).not.toContain(`/organizer/events/${id}/edit`);
    expect(manage.text).not.toContain(`/organizer/events/${id}/publish`);
    expect(manage.text).toContain("Vagas disponíveis");
    expect(manage.text).toMatch(/Vagas disponíveis[\s\S]*?>\s*0\s*</);

    const edit = await request(app)
      .post(`/organizer/events/${id}/edit`)
      .set("Cookie", cookie)
      .type("form")
      .send({ ...payload, name: "Novo nome F05" });
    expect(edit.status).toBe(400);
    expect(edit.text).toContain('data-testid="form-error"');

    const publish = await request(app)
      .post(`/organizer/events/${id}/publish`)
      .set("Cookie", cookie);
    expect(publish.status).toBe(400);

    const stillCancelled = await pool.query<{ status: string; name: string }>(
      "SELECT status, name FROM events WHERE id = $1",
      [id],
    );
    expect(stillCancelled.rows[0]).toMatchObject({
      status: "cancelled",
      name: payload.name,
    });

    await pool.query(
      "UPDATE tickets SET gateway_due_at = now() - interval '1 second' WHERE id = $1",
      [t5],
    );
    await resolveDueTickets();
    const t5Late = await partnerTicket(t5);
    expect(t5Late.body.status).toBe("cancelled");
    const t6Late = await partnerTicket(t6);
    expect(t6Late.body.status).toBe("refunded");
  });

  it("F05-C05 late slow gateway response does not change a cancelled pending ticket", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent({ name: "Show F05 C05" });
    const slow = await partnerPurchase(id, {
      buyerEmail: "slow@example.test",
      cardNumber: CARD_SLOW_APPROVE,
    });
    expect(slow.status).toBe(202);
    const ticketId = slow.body.ticketId as string;
    await pool.query(
      "UPDATE tickets SET gateway_due_at = now() + interval '1 hour' WHERE id = $1",
      [ticketId],
    );

    const cancel = await request(app)
      .post(`/organizer/events/${id}/cancel`)
      .set("Cookie", cookie);
    expect(cancel.status).toBe(302);

    expect((await partnerTicket(ticketId)).body.status).toBe("cancelled");

    await new Promise((resolve) => setTimeout(resolve, 500));
    await resolveDueTickets();
    expect((await partnerTicket(ticketId)).body.status).toBe("cancelled");
  });

  it("F05-C07 cancelling a draft is rejected and the draft stays draft", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createDraft(cookie, {
      name: "Rascunho F05 C07",
    });

    const manage = await request(app)
      .get(`/organizer/events/${id}`)
      .set("Cookie", cookie);
    expect(manage.text).not.toContain(`/organizer/events/${id}/cancel`);

    const cancel = await request(app)
      .post(`/organizer/events/${id}/cancel`)
      .set("Cookie", cookie);
    expect(cancel.status).toBe(400);
    expect(cancel.text).toContain('data-testid="form-error"');
    expect(cancel.text).toContain(payload.name);

    const row = await pool.query<{ status: string }>(
      "SELECT status FROM events WHERE id = $1",
      [id],
    );
    expect(row.rows[0]?.status).toBe("draft");
  });

  it("cancelling twice is rejected and the event stays cancelled", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent({ name: "Show F05 twice" });
    const first = await request(app)
      .post(`/organizer/events/${id}/cancel`)
      .set("Cookie", cookie);
    expect(first.status).toBe(302);

    const second = await request(app)
      .post(`/organizer/events/${id}/cancel`)
      .set("Cookie", cookie);
    expect(second.status).toBe(400);
    expect(second.text).toContain('data-testid="form-error"');

    const row = await pool.query<{ status: string }>(
      "SELECT status FROM events WHERE id = $1",
      [id],
    );
    expect(row.rows[0]?.status).toBe("cancelled");
  });

  it("declined tickets stay declined after event cancellation", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createPublishedEvent({ name: "Show F05 declined" });
    const declined = await partnerPurchase(id, {
      buyerEmail: "no@example.test",
      cardNumber: CARD_DECLINE,
    });
    expect(declined.status).toBe(202);
    expect(await waitForTicketStatus(declined.body.ticketId, "declined")).toBe(
      "declined",
    );

    const cancel = await request(app)
      .post(`/organizer/events/${id}/cancel`)
      .set("Cookie", cookie);
    expect(cancel.status).toBe(302);
    expect((await partnerTicket(declined.body.ticketId)).body.status).toBe(
      "declined",
    );
  });

  it("F05-C08 organizer B cannot cancel organizer A event and A stays published (R13)", async () => {
    const cookieA = await organizerCookie("a");
    const cookieB = await organizerCookie("b");
    const { id, payload } = await createPublishedEvent({
      name: "Evento Secreto F05 A",
      location: "Local secreto F05",
    });

    const cancelB = await request(app)
      .post(`/organizer/events/${id}/cancel`)
      .set("Cookie", cookieB);
    expect(cancelB.status).toBe(404);
    expect(cancelB.text).not.toContain(payload.name);
    expect(cancelB.text).not.toContain("Local secreto F05");

    const manageB = await request(app)
      .get(`/organizer/events/${id}`)
      .set("Cookie", cookieB);
    expect(manageB.status).toBe(404);
    expect(manageB.text).not.toContain(payload.name);

    const row = await pool.query<{ status: string }>(
      "SELECT status FROM events WHERE id = $1",
      [id],
    );
    expect(row.rows[0]?.status).toBe("published");

    const stillListed = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", PARTNER_KEY);
    expect(
      stillListed.body.find((event: { id: string }) => event.id === id),
    ).toBeTruthy();

    const ownerManage = await request(app)
      .get(`/organizer/events/${id}`)
      .set("Cookie", cookieA);
    expect(ownerManage.status).toBe(200);
    expect(ownerManage.text).toContain(payload.name);
  });

  it("F05-C09 visitor is redirected to login and participant gets 403 on cancel POST", async () => {
    const { id } = await createPublishedEvent({ name: "Show F05 C09" });

    const visitor = await request(app).post(`/organizer/events/${id}/cancel`);
    expect(visitor.status).toBe(302);
    expect(visitor.headers.location).toBe("/login");

    const participant = await request(app)
      .post(`/organizer/events/${id}/cancel`)
      .set("Cookie", await participantCookie());
    expect(participant.status).toBe(403);
    expect(participant.text).toContain("Acesso negado");
    expect(participant.text).not.toContain("Show F05 C09");

    const row = await pool.query<{ status: string }>(
      "SELECT status FROM events WHERE id = $1",
      [id],
    );
    expect(row.rows[0]?.status).toBe("published");
  });

  it("storefront tickets show cancelled/refunded labels on Meus ingressos after event cancel", async () => {
    const cookieOrg = await organizerCookie("a");
    const cookiePart = await participantCookie();
    const { id, payload } = await createPublishedEvent({
      name: "Show F05 my-tickets",
      capacity: "3",
    });

    const confirmedBuy = await request(app)
      .post(`/events/${id}/purchase`)
      .set("Cookie", cookiePart)
      .type("form")
      .send({ cardNumber: CARD_APPROVE });
    expect(confirmedBuy.status).toBe(302);

    const afterConfirmBuy = await pool.query<{ id: string }>(
      "SELECT id FROM tickets WHERE event_id = $1",
      [id],
    );
    expect(afterConfirmBuy.rows).toHaveLength(1);
    expect(
      await waitForTicketStatus(afterConfirmBuy.rows[0]!.id, "confirmed"),
    ).toBe("confirmed");

    const pendingBuy = await request(app)
      .post(`/events/${id}/purchase`)
      .set("Cookie", cookiePart)
      .type("form")
      .send({ cardNumber: CARD_SLOW_APPROVE });
    expect(pendingBuy.status).toBe(302);

    const pending = await pool.query<{ id: string }>(
      "SELECT id FROM tickets WHERE event_id = $1 AND status = 'pending'",
      [id],
    );
    expect(pending.rows).toHaveLength(1);
    await pool.query(
      "UPDATE tickets SET gateway_due_at = now() + interval '1 hour' WHERE id = $1",
      [pending.rows[0]!.id],
    );

    const cancel = await request(app)
      .post(`/organizer/events/${id}/cancel`)
      .set("Cookie", cookieOrg);
    expect(cancel.status).toBe(302);

    const myTickets = await request(app)
      .get("/my-tickets")
      .set("Cookie", cookiePart);
    expect(myTickets.status).toBe(200);
    expect(myTickets.text).toContain(payload.name);
    expect(myTickets.text).toContain("cancelado");
    expect(myTickets.text).toContain("estornado");
  });
});
