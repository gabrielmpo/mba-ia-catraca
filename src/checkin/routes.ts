import type { Express, NextFunction, Request, Response } from "express";
import { loadOwnedEvent, renderNotFound } from "../events/owned.js";
import { toEventView } from "../events/present.js";
import { eventToFormValues } from "../events/validate.js";
import { checkInByCode } from "./service.js";

function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
}

function requireOwnedEvent(req: Request, res: Response) {
  const event = req.ownedEvent;
  if (!event) {
    renderNotFound(req, res);
    return null;
  }
  return event;
}

async function renderManagePage(
  req: Request,
  res: Response,
  checkinMessage: string | null,
): Promise<void> {
  const event = requireOwnedEvent(req, res);
  if (!event) {
    return;
  }
  const view = await toEventView(event);
  res.status(200).render("organizer/event-manage", {
    title: "Gestão do evento",
    currentUser: req.currentUser ?? null,
    event: view,
    error: null,
    values: eventToFormValues(event),
    checkinMessage,
  });
}

export function registerCheckinRoutes(app: Express): void {
  app.post(
    "/organizer/events/:id/checkin",
    asyncHandler(loadOwnedEvent),
    asyncHandler(async (req, res) => {
      const owned = requireOwnedEvent(req, res);
      if (!owned) {
        return;
      }

      const result = await checkInByCode(owned.id, req.body?.code);
      await renderManagePage(req, res, result.message);
    }),
  );
}
