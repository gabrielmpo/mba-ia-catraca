import type { Request, Response } from "express";
import { pool } from "../db/pool.js";
import {
  clearSessionCookie,
  parseCookies,
  serializeSessionCookie,
  SESSION_COOKIE,
} from "../lib/cookies.js";
import { newSessionId } from "../lib/ids.js";
import { findUserById, type UserRecord, type UserRole } from "./users.js";

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
};

declare module "express-serve-static-core" {
  interface Request {
    currentUser?: SessionUser;
    sessionId?: string;
  }
}

function toSessionUser(user: UserRecord): SessionUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

export async function loadSession(req: Request): Promise<void> {
  const cookies = parseCookies(req.headers.cookie);
  const sessionId = cookies[SESSION_COOKIE];
  if (!sessionId) {
    return;
  }

  const result = await pool.query<{ user_id: string; expires_at: Date }>(
    `SELECT user_id, expires_at
     FROM sessions
     WHERE id = $1`,
    [sessionId],
  );
  const row = result.rows[0];
  if (!row) {
    return;
  }
  if (row.expires_at.getTime() <= Date.now()) {
    await pool.query("DELETE FROM sessions WHERE id = $1", [sessionId]);
    return;
  }

  const user = await findUserById(row.user_id);
  if (!user) {
    await pool.query("DELETE FROM sessions WHERE id = $1", [sessionId]);
    return;
  }

  req.sessionId = sessionId;
  req.currentUser = toSessionUser(user);
}

export async function createSession(
  res: Response,
  userId: string,
): Promise<void> {
  const sessionId = newSessionId();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await pool.query(
    `INSERT INTO sessions (id, user_id, expires_at)
     VALUES ($1, $2, $3)`,
    [sessionId, userId, expiresAt.toISOString()],
  );
  res.setHeader(
    "Set-Cookie",
    serializeSessionCookie(sessionId, SESSION_TTL_SECONDS),
  );
}

export async function destroySession(
  req: Request,
  res: Response,
): Promise<void> {
  if (req.sessionId) {
    await pool.query("DELETE FROM sessions WHERE id = $1", [req.sessionId]);
  }
  res.setHeader("Set-Cookie", clearSessionCookie());
  req.sessionId = undefined;
  req.currentUser = undefined;
}
