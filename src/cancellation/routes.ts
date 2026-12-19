import type { Express, NextFunction, Request, Response } from "express";
import { toEventView } from "../events/present.js";
import { loadOwnedEvent, renderNotFound } from "../events/owned.js";
import { eventToFormValues } from "../events/validate.js";
import { cancelPublishedEvent } from "./cancel.js";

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

async function renderManage(
  req: Request,
  res: Response,
  event: NonNullable<Request["ownedEvent"]>,
  status: number,
  error: string,
): Promise<void> {
  const view = await toEventView(event);
  res.status(status).render("organizer/event-manage", {
    title: "Gestão do evento",
    currentUser: req.currentUser ?? null,
    event: view,
    error,
    values: eventToFormValues(event),
  });
}

export function registerCancellationRoutes(app: Express): void {
  app.post(
    "/organizer/events/:id/cancel",
    asyncHandler(loadOwnedEvent),
    asyncHandler(async (req, res) => {
      const owned = requireOwnedEvent(req, res);
      if (!owned) {
        return;
      }

      const result = await cancelPublishedEvent(owned.id, req.currentUser!.id);
      if (!result.ok && result.reason === "missing") {
        renderNotFound(req, res);
        return;
      }
      if (!result.ok && result.reason === "already_cancelled") {
        await renderManage(
          req,
          res,
          result.event,
          400,
          "Este evento já foi cancelado.",
        );
        return;
      }
      if (!result.ok && result.reason === "not_published") {
        await renderManage(
          req,
          res,
          result.event,
          400,
          "Somente eventos publicados podem ser cancelados.",
        );
        return;
      }
      if (!result.ok) {
        renderNotFound(req, res);
        return;
      }

      res.redirect(`/organizer/events/${result.event.id}`);
    }),
  );
}
