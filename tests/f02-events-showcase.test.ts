import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { formatStartsAtApi, formatStartsAtInput } from "../src/lib/datetime.js";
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

const createdEventIds: string[] = [];

async function login(email: string, password: string) {
  return request(app).post("/login").type("form").send({ email, password });
}

function futureStartsAt(daysAhead = 40): string {
  return formatStartsAtInput(
    new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000),
  );
}

function yesterdayStartsAt(): string {
  return formatStartsAtInput(new Date(Date.now() - 24 * 60 * 60 * 1000));
}

function validPayload(overrides: Record<string, string> = {}) {
  return {
    name: `Show F02 ${Date.now()}`,
    startsAt: futureStartsAt(),
    location: "Bar Central",
    capacity: "2",
    price: "100,00",
    ...overrides,
  };
}

async function organizerCookie(which: "a" | "b" = "a") {
  const creds = which === "a" ? ORGANIZER_A : ORGANIZER_B;
  const response = await login(creds.email, creds.password);
  return cookieHeader(response);
}

async function createDraft(
  cookie: string,
  overrides: Record<string, string> = {},
) {
  const payload = validPayload(overrides);
  const response = await request(app)
    .post("/organizer/events/new")
    .set("Cookie", cookie)
    .type("form")
    .send(payload);
  expect(response.status).toBe(302);
  const location = String(response.headers.location);
  const id = location.split("/").pop() ?? "";
  createdEventIds.push(id);
  return { id, payload, location };
}

describe("F02 events showcase", () => {
  beforeAll(async () => {
    await prepareDatabase();
    await pool.query(
      `DELETE FROM tickets WHERE id LIKE 'tkt_f02%' OR code LIKE 'F02%'`,
    );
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

  it("F02-C01 organizer A creates a draft with future date, capacity 2 and R$ 100,00", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createDraft(cookie, {
      name: "Show F02 C01",
    });
    expect(id).toMatch(/^evt_[a-z0-9]{8}$/);

    const row = await pool.query<{
      status: string;
      capacity: number;
      price_cents: number;
      organizer_id: string;
    }>(
      "SELECT status, capacity, price_cents, organizer_id FROM events WHERE id = $1",
      [id],
    );
    expect(row.rows[0]).toMatchObject({
      status: "draft",
      capacity: 2,
      price_cents: 10000,
      organizer_id: "usr_orga0001",
    });

    const manage = await request(app)
      .get(`/organizer/events/${id}`)
      .set("Cookie", cookie);
    expect(manage.status).toBe(200);
    expect(manage.text).toContain(payload.name);
    expect(manage.text).toContain("Rascunho");
  });

  it("F02-C02 creating an event with yesterday's date is rejected", async () => {
    const cookie = await organizerCookie("a");
    const before = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM events",
    );
    const response = await request(app)
      .post("/organizer/events/new")
      .set("Cookie", cookie)
      .type("form")
      .send(validPayload({ startsAt: yesterdayStartsAt(), name: "Passado" }));
    expect(response.status).toBe(400);
    expect(response.text).toContain('data-testid="form-error"');
    const after = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM events",
    );
    expect(after.rows[0]?.count).toBe(before.rows[0]?.count);
  });

  it("F02-C03 editing a valid event to yesterday is rejected (R01)", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createDraft(cookie, { name: "Show F02 C03" });
    const response = await request(app)
      .post(`/organizer/events/${id}/edit`)
      .set("Cookie", cookie)
      .type("form")
      .send({ ...payload, startsAt: yesterdayStartsAt() });
    expect(response.status).toBe(400);
    expect(response.text).toContain('data-testid="form-error"');

    const row = await pool.query<{ starts_at: Date }>(
      "SELECT starts_at FROM events WHERE id = $1",
      [id],
    );
    expect(new Date(row.rows[0]!.starts_at).getTime()).toBeGreaterThan(Date.now());
  });

  it("F02-C04 draft is hidden from the storefront and partner API", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createDraft(cookie, {
      name: "Rascunho Invisivel F02",
    });

    const home = await request(app).get("/");
    expect(home.status).toBe(200);
    expect(home.text).not.toContain(payload.name);
    expect(home.text).not.toContain(id);

    const detail = await request(app).get(`/events/${id}`);
    expect(detail.status).toBe(404);
    expect(detail.text).not.toContain(payload.name);

    const api = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", PARTNER_KEY);
    expect(api.status).toBe(200);
    expect(api.body).toEqual(expect.any(Array));
    expect(api.body.find((event: { id: string }) => event.id === id)).toBeUndefined();
  });

  it("F02-C05 publishing shows the event on the storefront and partner API", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createDraft(cookie, {
      name: "Show Publicado F02 C05",
    });

    const publish = await request(app)
      .post(`/organizer/events/${id}/publish`)
      .set("Cookie", cookie);
    expect(publish.status).toBe(302);

    const status = await pool.query<{ status: string }>(
      "SELECT status FROM events WHERE id = $1",
      [id],
    );
    expect(status.rows[0]?.status).toBe("published");

    const home = await request(app).get("/");
    expect(home.text).toContain(payload.name);
    expect(home.text).toContain("Vagas disponíveis");
    expect(home.text).toContain("Lotação");

    const detail = await request(app).get(`/events/${id}`);
    expect(detail.status).toBe(200);
    expect(detail.text).toContain(payload.name);
    expect(detail.text).toContain("Bar Central");

    const api = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", PARTNER_KEY);
    const listed = api.body.find((event: { id: string }) => event.id === id);
    expect(listed).toMatchObject({
      id,
      name: payload.name,
      priceCents: 10000,
      availableSeats: 2,
    });
    expect(listed.startsAt).toMatch(/-03:00$/);
    const stored = await pool.query<{ starts_at: Date }>(
      "SELECT starts_at FROM events WHERE id = $1",
      [id],
    );
    expect(listed.startsAt).toBe(formatStartsAtApi(new Date(stored.rows[0]!.starts_at)));
  });

  it("F02-C06 capacity 0 or price 0 is rejected (R01)", async () => {
    const cookie = await organizerCookie("a");
    const capacityZero = await request(app)
      .post("/organizer/events/new")
      .set("Cookie", cookie)
      .type("form")
      .send(validPayload({ capacity: "0", name: "Lotacao zero" }));
    expect(capacityZero.status).toBe(400);
    expect(capacityZero.text).toContain('data-testid="form-error"');

    const priceZero = await request(app)
      .post("/organizer/events/new")
      .set("Cookie", cookie)
      .type("form")
      .send(validPayload({ price: "0", name: "Preco zero" }));
    expect(priceZero.status).toBe(400);
    expect(priceZero.text).toContain('data-testid="form-error"');

    const priceNegative = await request(app)
      .post("/organizer/events/new")
      .set("Cookie", cookie)
      .type("form")
      .send(validPayload({ price: "-10,00", name: "Preco negativo" }));
    expect(priceNegative.status).toBe(400);
    expect(priceNegative.text).toContain('data-testid="form-error"');
  });

  it("F02-C07 reducing capacity below occupied seats is rejected; increasing is accepted (R03)", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createDraft(cookie, {
      name: "Show Lotacao F02 C07",
      capacity: "2",
    });
    await pool.query(
      `INSERT INTO tickets (
         id, event_id, user_id, buyer_email, code, status, price_cents_paid, channel
       ) VALUES
         ('tkt_f02c0701', $1, 'usr_part0001', 'participante@catraca.local', 'F02C070A', 'pending', 10000, 'storefront'),
         ('tkt_f02c0702', $1, 'usr_part0001', 'participante@catraca.local', 'F02C070B', 'pending', 10000, 'storefront')`,
      [id],
    );

    const reduce = await request(app)
      .post(`/organizer/events/${id}/edit`)
      .set("Cookie", cookie)
      .type("form")
      .send({ ...payload, capacity: "1" });
    expect(reduce.status).toBe(400);
    expect(reduce.text).toContain('data-testid="form-error"');
    const afterReduce = await pool.query<{ capacity: number }>(
      "SELECT capacity FROM events WHERE id = $1",
      [id],
    );
    expect(afterReduce.rows[0]?.capacity).toBe(2);

    const increase = await request(app)
      .post(`/organizer/events/${id}/edit`)
      .set("Cookie", cookie)
      .type("form")
      .send({ ...payload, capacity: "3" });
    expect(increase.status).toBe(302);
    const afterIncrease = await pool.query<{ capacity: number }>(
      "SELECT capacity FROM events WHERE id = $1",
      [id],
    );
    expect(afterIncrease.rows[0]?.capacity).toBe(3);
  });

  it("F02-C08 changing event price does not rewrite tickets.price_cents_paid (R03)", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createDraft(cookie, {
      name: "Show Preco F02 C08",
    });
    await pool.query(
      `INSERT INTO tickets (
         id, event_id, user_id, buyer_email, code, status, price_cents_paid, channel
       ) VALUES
         ('tkt_f02c0801', $1, 'usr_part0001', 'participante@catraca.local', 'F02C080A', 'confirmed', 10000, 'storefront')`,
      [id],
    );

    const edit = await request(app)
      .post(`/organizer/events/${id}/edit`)
      .set("Cookie", cookie)
      .type("form")
      .send({ ...payload, price: "150,00" });
    expect(edit.status).toBe(302);

    const event = await pool.query<{ price_cents: number }>(
      "SELECT price_cents FROM events WHERE id = $1",
      [id],
    );
    expect(event.rows[0]?.price_cents).toBe(15000);
    const ticket = await pool.query<{ price_cents_paid: number }>(
      "SELECT price_cents_paid FROM tickets WHERE id = 'tkt_f02c0801'",
    );
    expect(ticket.rows[0]?.price_cents_paid).toBe(10000);
  });

  it("F02-C09 management page has edit and publish (R04)", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createDraft(cookie, { name: "Show Gestao F02 C09" });
    const manage = await request(app)
      .get(`/organizer/events/${id}`)
      .set("Cookie", cookie);
    expect(manage.status).toBe(200);
    expect(manage.text).toContain("Gestão do evento");
    expect(manage.text).toContain(`/organizer/events/${id}/edit`);
    expect(manage.text).toContain(`/organizer/events/${id}/publish`);
    expect(manage.text).toContain('name="name"');
    expect(manage.text).toContain('name="startsAt"');
    expect(manage.text).toContain('name="location"');
    expect(manage.text).toContain('name="capacity"');
    expect(manage.text).toContain('name="price"');
  });

  it("F02-C10 organizer B cannot list or open organizer A event (R13)", async () => {
    const cookieA = await organizerCookie("a");
    const cookieB = await organizerCookie("b");
    const { id, payload } = await createDraft(cookieA, {
      name: "Evento Secreto de A",
      location: "Local secreto A",
    });

    const listB = await request(app)
      .get("/organizer/events")
      .set("Cookie", cookieB);
    expect(listB.status).toBe(200);
    expect(listB.text).not.toContain(payload.name);
    expect(listB.text).not.toContain(id);
    expect(listB.text).not.toContain("Local secreto A");

    const manageB = await request(app)
      .get(`/organizer/events/${id}`)
      .set("Cookie", cookieB);
    expect(manageB.status).toBe(404);
    expect(manageB.text).not.toContain(payload.name);
    expect(manageB.text).not.toContain("Local secreto A");
    expect(manageB.text).not.toContain("10000");
    expect(manageB.text).not.toContain("capacity");

    const editB = await request(app)
      .post(`/organizer/events/${id}/edit`)
      .set("Cookie", cookieB)
      .type("form")
      .send({ ...payload, name: "Hackeado" });
    expect(editB.status).toBe(404);
    expect(editB.text).not.toContain(payload.name);

    const publishB = await request(app)
      .post(`/organizer/events/${id}/publish`)
      .set("Cookie", cookieB);
    expect(publishB.status).toBe(404);

    const stillDraft = await pool.query<{ status: string; name: string }>(
      "SELECT status, name FROM events WHERE id = $1",
      [id],
    );
    expect(stillDraft.rows[0]).toMatchObject({
      status: "draft",
      name: payload.name,
    });
  });

  it("F02-C11 partner API without or with invalid key returns 401", async () => {
    const missing = await request(app).get("/api/partner/events");
    expect(missing.status).toBe(401);
    expect(missing.body).toEqual({ error: "unauthorized" });

    const invalid = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", "wrong-key");
    expect(invalid.status).toBe(401);
    expect(invalid.body).toEqual({ error: "unauthorized" });
  });

  it("F02-C12 partner API returns the contracted JSON shape", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createDraft(cookie, {
      name: "Show API F02 C12",
    });
    await request(app)
      .post(`/organizer/events/${id}/publish`)
      .set("Cookie", cookie);

    const api = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", PARTNER_KEY);
    expect(api.status).toBe(200);
    expect(Array.isArray(api.body)).toBe(true);
    const listed = api.body.find((event: { id: string }) => event.id === id);
    expect(listed).toBeTruthy();
    expect(Object.keys(listed).sort()).toEqual(
      ["availableSeats", "id", "name", "priceCents", "startsAt"].sort(),
    );
    expect(listed).toEqual({
      id,
      name: payload.name,
      startsAt: listed.startsAt,
      priceCents: 10000,
      availableSeats: 2,
    });
  });

  it("visitor is redirected to login and participant gets 403 on organizer event routes", async () => {
    const visitor = await request(app).get("/organizer/events");
    expect(visitor.status).toBe(302);
    expect(visitor.headers.location).toBe("/login");

    const visitorNew = await request(app).get("/organizer/events/new");
    expect(visitorNew.status).toBe(302);
    expect(visitorNew.headers.location).toBe("/login");

    const participantLogin = await login(PARTICIPANT.email, PARTICIPANT.password);
    const participant = await request(app)
      .get("/organizer/events")
      .set("Cookie", cookieHeader(participantLogin));
    expect(participant.status).toBe(403);
    expect(participant.text).toContain("Acesso negado");
    expect(participant.text).not.toMatch(/evt_/);
  });

  it("participant cannot see draft events on the public detail page", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createDraft(cookie, {
      name: "Rascunho Participante",
    });
    const participantLogin = await login(PARTICIPANT.email, PARTICIPANT.password);
    const detail = await request(app)
      .get(`/events/${id}`)
      .set("Cookie", cookieHeader(participantLogin));
    expect(detail.status).toBe(404);
    expect(detail.text).not.toContain(payload.name);

    const home = await request(app)
      .get("/")
      .set("Cookie", cookieHeader(participantLogin));
    expect(home.text).not.toContain(payload.name);
  });

  it("publishing an already published event is a no-op", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createDraft(cookie, { name: "Show Republicar" });
    await request(app)
      .post(`/organizer/events/${id}/publish`)
      .set("Cookie", cookie);
    const again = await request(app)
      .post(`/organizer/events/${id}/publish`)
      .set("Cookie", cookie);
    expect(again.status).toBe(302);
    const status = await pool.query<{ status: string }>(
      "SELECT status FROM events WHERE id = $1",
      [id],
    );
    expect(status.rows[0]?.status).toBe("published");
  });

  it("cancelled events cannot be edited or republished and stay off the storefront", async () => {
    const cookie = await organizerCookie("a");
    const { id, payload } = await createDraft(cookie, {
      name: "Show Cancelado F02",
    });
    await request(app)
      .post(`/organizer/events/${id}/publish`)
      .set("Cookie", cookie);
    await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [
      id,
    ]);

    const edit = await request(app)
      .post(`/organizer/events/${id}/edit`)
      .set("Cookie", cookie)
      .type("form")
      .send({ ...payload, name: "Novo nome" });
    expect(edit.status).toBe(400);
    expect(edit.text).toContain('data-testid="form-error"');

    const publish = await request(app)
      .post(`/organizer/events/${id}/publish`)
      .set("Cookie", cookie);
    expect(publish.status).toBe(400);

    const home = await request(app).get("/");
    expect(home.text).not.toContain("Show Cancelado F02");
    const api = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", PARTNER_KEY);
    expect(api.body.find((event: { id: string }) => event.id === id)).toBeUndefined();
  });

  it("availableSeats on the partner API follows R05 with pending and confirmed tickets", async () => {
    const cookie = await organizerCookie("a");
    const { id } = await createDraft(cookie, {
      name: "Show Vagas API",
      capacity: "3",
    });
    await request(app)
      .post(`/organizer/events/${id}/publish`)
      .set("Cookie", cookie);
    await pool.query(
      `INSERT INTO tickets (
         id, event_id, user_id, buyer_email, code, status, price_cents_paid, channel
       ) VALUES
         ('tkt_f02seat1', $1, 'usr_part0001', 'participante@catraca.local', 'F02SEAT1', 'pending', 10000, 'storefront'),
         ('tkt_f02seat2', $1, 'usr_part0001', 'participante@catraca.local', 'F02SEAT2', 'confirmed', 10000, 'storefront'),
         ('tkt_f02seat3', $1, 'usr_part0001', 'participante@catraca.local', 'F02SEAT3', 'declined', 10000, 'storefront')`,
      [id],
    );

    const api = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", PARTNER_KEY);
    const listed = api.body.find((event: { id: string }) => event.id === id);
    expect(listed.availableSeats).toBe(1);

    const home = await request(app).get("/");
    expect(home.text).toContain("Show Vagas API");
    expect(home.text).toContain("Vagas disponíveis");
  });

  it("startsAt equal to now is rejected on create", async () => {
    const cookie = await organizerCookie("a");
    const nowLocal = formatStartsAtInput(new Date());
    const response = await request(app)
      .post("/organizer/events/new")
      .set("Cookie", cookie)
      .type("form")
      .send(validPayload({ startsAt: nowLocal, name: "Agora mesmo" }));
    expect(response.status).toBe(400);
    expect(response.text).toContain('data-testid="form-error"');
  });

  it("organizer event list only shows own events and links to management", async () => {
    const cookieA = await organizerCookie("a");
    const cookieB = await organizerCookie("b");
    const eventA = await createDraft(cookieA, { name: "Lista A F02" });
    await createDraft(cookieB, { name: "Lista B F02" });

    const listA = await request(app)
      .get("/organizer/events")
      .set("Cookie", cookieA);
    expect(listA.status).toBe(200);
    expect(listA.text).toContain("Lista A F02");
    expect(listA.text).toContain(`/organizer/events/${eventA.id}`);
    expect(listA.text).not.toContain("Lista B F02");

    const listB = await request(app)
      .get("/organizer/events")
      .set("Cookie", cookieB);
    expect(listB.text).toContain("Lista B F02");
    expect(listB.text).not.toContain("Lista A F02");
  });
});
