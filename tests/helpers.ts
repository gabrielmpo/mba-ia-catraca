import { pool } from "../src/db/pool.js";
import { migrate } from "../src/db/migrate.js";
import { seed } from "../src/db/seed.js";

export async function prepareDatabase(): Promise<void> {
  await pool.query("SELECT 1");
  await migrate();
  await seed();
}

export async function countUsersByEmail(email: string): Promise<number> {
  const result = await pool.query<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM users WHERE lower(email) = lower($1)",
    [email],
  );
  return result.rows[0]?.count ?? 0;
}

export function cookieHeader(response: {
  headers: { [key: string]: unknown };
}): string {
  const raw = response.headers["set-cookie"];
  const cookies = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
  return cookies
    .map((cookie) => String(cookie).split(";")[0])
    .filter(Boolean)
    .join("; ");
}
