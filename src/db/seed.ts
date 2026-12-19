import { pool } from "./pool.js";
import { hashPassword } from "../lib/password.js";
import { normalizeEmail } from "../auth/users.js";

const SEED_USERS = [
  {
    id: "usr_orga0001",
    name: "Organizador A",
    email: "organizador.a@catraca.local",
    role: "organizer",
  },
  {
    id: "usr_orgb0001",
    name: "Organizador B",
    email: "organizador.b@catraca.local",
    role: "organizer",
  },
  {
    id: "usr_part0001",
    name: "Participante",
    email: "participante@catraca.local",
    role: "participant",
  },
] as const;

const SEED_PASSWORD = "catraca123";

export async function seed(): Promise<void> {
  const passwordHash = await hashPassword(SEED_PASSWORD);
  for (const user of SEED_USERS) {
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [
        user.id,
        user.name,
        normalizeEmail(user.email),
        passwordHash,
        user.role,
      ],
    );
  }
}
