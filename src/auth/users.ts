import { pool } from "../db/pool.js";
import { newUserId } from "../lib/ids.js";
import { hashPassword } from "../lib/password.js";

export type UserRole = "participant" | "organizer";

export type UserRecord = {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function findUserByEmail(
  email: string,
): Promise<UserRecord | null> {
  const result = await pool.query<UserRecord>(
    `SELECT id, name, email, password_hash, role
     FROM users
     WHERE lower(email) = lower($1)`,
    [normalizeEmail(email)],
  );
  return result.rows[0] ?? null;
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  const result = await pool.query<UserRecord>(
    `SELECT id, name, email, password_hash, role
     FROM users
     WHERE id = $1`,
    [id],
  );
  return result.rows[0] ?? null;
}

export async function createParticipant(input: {
  name: string;
  email: string;
  password: string;
}): Promise<UserRecord> {
  const passwordHash = await hashPassword(input.password);
  const user: UserRecord = {
    id: newUserId(),
    name: input.name.trim(),
    email: normalizeEmail(input.email),
    password_hash: passwordHash,
    role: "participant",
  };
  await pool.query(
    `INSERT INTO users (id, name, email, password_hash, role)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.id, user.name, user.email, user.password_hash, user.role],
  );
  return user;
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: string }).code === "23505"
  );
}
