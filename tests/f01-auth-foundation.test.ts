import { readFile } from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { pool } from "../src/db/pool.js";
import { seed } from "../src/db/seed.js";
import { availableSeats, occupiedSeats } from "../src/lib/seats.js";
import {
  cookieHeader,
  countUsersByEmail,
  prepareDatabase,
} from "./helpers.js";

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

async function login(email: string, password: string) {
  return request(app).post("/login").type("form").send({ email, password });
}

describe("F01 auth foundation", () => {
  beforeAll(async () => {
    await prepareDatabase();
  });

  afterAll(async () => {
    await pool.query("DELETE FROM tickets WHERE event_id = $1", ["evt_seat0001"]);
    await pool.query("DELETE FROM events WHERE id = $1", ["evt_seat0001"]);
    await pool.query("DELETE FROM users WHERE email LIKE $1", [
      "%@example.test",
    ]);
  });

  it("F01-C01 GET /health returns 200", async () => {
    const response = await request(app).get("/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("F01-C02 organizer A logs in and can open /organizer", async () => {
    const loginResponse = await login(ORGANIZER_A.email, ORGANIZER_A.password);
    expect(loginResponse.status).toBe(302);
    expect(loginResponse.headers.location).toBe("/organizer");
    const cookie = cookieHeader(loginResponse);
    expect(cookie).toContain("catraca_session=");
    expect(String(loginResponse.headers["set-cookie"])).toMatch(/HttpOnly/i);

    const area = await request(app).get("/organizer").set("Cookie", cookie);
    expect(area.status).toBe(200);
    expect(area.text).toContain("Área do organizador");
  });

  it("F01-C03 organizer B and seed participant can authenticate", async () => {
    const organizerB = await login(ORGANIZER_B.email, ORGANIZER_B.password);
    expect(organizerB.status).toBe(302);
    expect(cookieHeader(organizerB)).toContain("catraca_session=");

    const participant = await login(PARTICIPANT.email, PARTICIPANT.password);
    expect(participant.status).toBe(302);
    expect(participant.headers.location).toBe("/");
    const home = await request(app)
      .get("/")
      .set("Cookie", cookieHeader(participant));
    expect(home.status).toBe(200);
    expect(home.text).toContain("Meus ingressos");
    expect(home.text).toContain("Sair");
  });

  it("F01-C04 seed is idempotent and does not duplicate accounts", async () => {
    await seed();
    await seed();
    const duplicates = await pool.query<{ email: string; count: string }>(
      "SELECT email, COUNT(*)::text AS count FROM users GROUP BY email HAVING COUNT(*) > 1",
    );
    expect(duplicates.rows).toEqual([]);
    expect(await countUsersByEmail(ORGANIZER_A.email)).toBe(1);
    expect(await countUsersByEmail(ORGANIZER_B.email)).toBe(1);
    expect(await countUsersByEmail(PARTICIPANT.email)).toBe(1);

    const organizerA = await login(ORGANIZER_A.email, ORGANIZER_A.password);
    const organizerB = await login(ORGANIZER_B.email, ORGANIZER_B.password);
    const participant = await login(PARTICIPANT.email, PARTICIPANT.password);
    expect(organizerA.status).toBe(302);
    expect(organizerB.status).toBe(302);
    expect(participant.status).toBe(302);
  });

  it("F01-C05 participant registers, logs in and logs out", async () => {
    const email = `novo.participante.${Date.now()}@example.test`;
    const register = await request(app).post("/register").type("form").send({
      name: "Nova Pessoa",
      email,
      password: "senha-forte",
    });
    expect(register.status).toBe(302);
    expect(await countUsersByEmail(email)).toBe(1);

    const role = await pool.query<{ role: string }>(
      "SELECT role FROM users WHERE email = $1",
      [email],
    );
    expect(role.rows[0]?.role).toBe("participant");

    await request(app)
      .post("/logout")
      .set("Cookie", cookieHeader(register));

    const loginResponse = await login(email, "senha-forte");
    expect(loginResponse.status).toBe(302);
    const cookie = cookieHeader(loginResponse);

    const loggedIn = await request(app).get("/").set("Cookie", cookie);
    expect(loggedIn.text).toContain("Sair");

    const logout = await request(app).post("/logout").set("Cookie", cookie);
    expect(logout.status).toBe(302);

    const afterLogout = await request(app).get("/organizer").set("Cookie", cookie);
    expect(afterLogout.status).toBe(302);
    expect(afterLogout.headers.location).toBe("/login");
  });

  it("F01-C06 duplicate email is rejected with form-error", async () => {
    const before = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM users",
    );
    const response = await request(app).post("/register").type("form").send({
      name: "Outro",
      email: "Participante@Catraca.Local",
      password: "qualquer",
    });
    expect(response.status).toBe(409);
    expect(response.text).toContain('data-testid="form-error"');
    const after = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM users",
    );
    expect(after.rows[0]?.count).toBe(before.rows[0]?.count);
    expect(await countUsersByEmail(PARTICIPANT.email)).toBe(1);
  });

  it("F01-C07 seed password is stored hashed", async () => {
    const result = await pool.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE email = $1",
      [PARTICIPANT.email],
    );
    const hash = result.rows[0]?.password_hash ?? "";
    expect(hash).not.toBe("catraca123");
    expect(hash.startsWith("$2")).toBe(true);
  });

  it("F01-C08 there is no organizer self-signup", async () => {
    const page = await request(app).get("/register");
    expect(page.status).toBe(200);
    expect(page.text.toLowerCase()).not.toContain("organizador");
    expect(page.text).not.toContain('name="role"');

    const email = `fake.organizer.${Date.now()}@example.test`;
    const response = await request(app).post("/register").type("form").send({
      name: "Tentativa",
      email,
      password: "senha-forte",
      role: "organizer",
    });
    expect(response.status).toBe(302);
    const created = await pool.query<{ role: string }>(
      "SELECT role FROM users WHERE email = $1",
      [email],
    );
    expect(created.rows[0]?.role).toBe("participant");
  });

  it("F01-C09 visitor cannot access /organizer/events", async () => {
    const response = await request(app).get("/organizer/events");
    expect([302, 403]).toContain(response.status);
    if (response.status === 302) {
      expect(response.headers.location).toBe("/login");
    }
    expect(response.text).not.toMatch(/evt_/);
    expect(response.text.toLowerCase()).not.toContain("show no bar");
  });

  it("F01-C10 authenticated participant cannot access /organizer/events", async () => {
    const loginResponse = await login(PARTICIPANT.email, PARTICIPANT.password);
    const response = await request(app)
      .get("/organizer/events")
      .set("Cookie", cookieHeader(loginResponse));
    expect([302, 403]).toContain(response.status);
    expect(response.text).not.toMatch(/evt_/);
    expect(response.text).not.toContain("capacity");
    if (response.status === 403) {
      expect(response.text).toContain("Acesso negado");
    }
  });

  it("F01-C13 simulated mode has no real payment key", async () => {
    const envExample = await readFile(
      path.resolve(process.cwd(), ".env.example"),
      "utf8",
    );
    const compose = await readFile(
      path.resolve(process.cwd(), "compose.yaml"),
      "utf8",
    );
    expect(envExample).toContain("GATEWAY_DELAY_SCALE=1");
    expect(compose).toContain("GATEWAY_DELAY_SCALE: ${GATEWAY_DELAY_SCALE:-1}");
    expect(envExample.toLowerCase()).not.toMatch(/sk_live|stripe|pagarme|mercadopago/);
    expect(compose.toLowerCase()).not.toMatch(/sk_live|stripe_secret|payment_api_key/);
  });

  it("F01-C14 occupied seats count pending + confirmed; cancelled available is 0", async () => {
    await pool.query(
      `INSERT INTO events (
         id, organizer_id, name, starts_at, location, capacity, price_cents, status
       ) VALUES (
         'evt_seat0001', 'usr_orga0001', 'Evento vagas', now() + interval '10 days',
         'Sala', 2, 1000, 'published'
       )
       ON CONFLICT (id) DO NOTHING`,
    );
    await pool.query("DELETE FROM tickets WHERE event_id = 'evt_seat0001'");
    await pool.query(
      `INSERT INTO tickets (
         id, event_id, user_id, buyer_email, code, status, price_cents_paid, channel
       ) VALUES
         ('tkt_seat0001', 'evt_seat0001', 'usr_part0001', 'participante@catraca.local', 'SEAT001A', 'pending', 1000, 'storefront'),
         ('tkt_seat0002', 'evt_seat0001', 'usr_part0001', 'participante@catraca.local', 'SEAT001B', 'confirmed', 1000, 'storefront'),
         ('tkt_seat0003', 'evt_seat0001', 'usr_part0001', 'participante@catraca.local', 'SEAT001C', 'declined', 1000, 'storefront')`,
    );

    expect(await occupiedSeats("evt_seat0001")).toBe(2);
    expect(
      await availableSeats({
        id: "evt_seat0001",
        capacity: 2,
        status: "published",
      }),
    ).toBe(0);
    expect(
      await availableSeats({
        id: "evt_seat0001",
        capacity: 2,
        status: "cancelled",
      }),
    ).toBe(0);
  });

  it("F01-C15 AGENTS.md and CLAUDE.md document commands and artifact map", async () => {
    const agents = await readFile(path.resolve(process.cwd(), "AGENTS.md"), "utf8");
    const claude = await readFile(path.resolve(process.cwd(), "CLAUDE.md"), "utf8");
    expect(agents).toContain("./scripts/up.sh");
    expect(agents).toContain("./scripts/down.sh");
    expect(agents).toContain("./scripts/gates.sh");
    expect(agents).toContain("docs/PRD.md");
    expect(agents).toContain("docs/features/F01-auth-foundation/");
    expect(claude).toContain("AGENTS.md");
  });

  it("partner API rejects missing or invalid X-Api-Key", async () => {
    const missing = await request(app).get("/api/partner/events");
    expect(missing.status).toBe(401);
    expect(missing.body).toEqual({ error: "unauthorized" });

    const invalid = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", "wrong-key");
    expect(invalid.status).toBe(401);
    expect(invalid.body).toEqual({ error: "unauthorized" });

    const valid = await request(app)
      .get("/api/partner/events")
      .set("X-Api-Key", "catraca-partner-key-dev");
    expect(valid.status).not.toBe(401);
  });

  it("rejects empty password and malformed email on register", async () => {
    const emptyPassword = await request(app).post("/register").type("form").send({
      name: "Nome",
      email: "ok@example.test",
      password: "",
    });
    expect(emptyPassword.status).toBe(400);
    expect(emptyPassword.text).toContain('data-testid="form-error"');

    const badEmail = await request(app).post("/register").type("form").send({
      name: "Nome",
      email: "nao-e-email",
      password: "senha",
    });
    expect(badEmail.status).toBe(400);
    expect(badEmail.text).toContain('data-testid="form-error"');
  });
});
