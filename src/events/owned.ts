import type { NextFunction, Request, Response } from "express";
import { findOwnedEvent } from "./store.js";
import type { EventRecord } from "./types.js";

declare module "express-serve-static-core" {
  interface Request {
    ownedEvent?: EventRecord;
  }
}

function routeId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? (raw[0] ?? "") : String(raw ?? "");
}

function renderNotFound(req: Request, res: Response): void {
  res.status(404).render("not-found", {
    title: "Página não encontrada",
    currentUser: req.currentUser ?? null,
  });
}

/**
 * Load an event owned by the session organizer.
 * Missing or foreign events render a generic 404 without leaking data (R13).
 */
export async function loadOwnedEvent(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const organizerId = req.currentUser?.id;
  if (!organizerId) {
    res.redirect("/login");
    return;
  }

  const event = await findOwnedEvent(routeId(req), organizerId);
  if (!event) {
    renderNotFound(req, res);
    return;
  }

  req.ownedEvent = event;
  next();
}

export { renderNotFound, routeId };
