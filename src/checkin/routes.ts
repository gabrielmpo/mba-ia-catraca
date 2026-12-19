import type { Express, NextFunction, Request, Response } from "express";
import { renderEventManagePage } from "../events/manage-page.js";
import { loadOwnedEvent, renderNotFound } from "../events/owned.js";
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
  await renderEventManagePage(req, res, event, { checkinMessage });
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
