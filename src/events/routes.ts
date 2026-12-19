import type { Express, NextFunction, Request, Response } from "express";
import { withTransaction } from "../db/tx.js";
import { formatStartsAtApi } from "../lib/datetime.js";
import { availableSeats, occupiedSeats } from "../lib/seats.js";
import { loadOwnedEvent, renderNotFound } from "./owned.js";
import { toEventView, toEventViews } from "./present.js";
import {
  findPublishedEventById,
  insertDraftEvent,
  listOrganizerEvents,
  listPublishedEvents,
  lockOwnedEvent,
  publishEvent,
  updateEvent,
} from "./store.js";
import {
  eventToFormValues,
  readEventForm,
  rejectCapacityBelowOccupied,
  validateEventInput,
} from "./validate.js";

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

export function registerEventRoutes(app: Express): void {
  app.get(
    "/",
    asyncHandler(async (req, res) => {
      const events = await toEventViews(await listPublishedEvents());
      res.render("home", {
        title: "Catraca",
        currentUser: req.currentUser ?? null,
        events,
      });
    }),
  );

  app.get(
    "/events/:id",
    asyncHandler(async (req, res) => {
      const raw = req.params.id;
      const id = Array.isArray(raw) ? (raw[0] ?? "") : String(raw ?? "");
      const event = await findPublishedEventById(id);
      if (!event) {
        renderNotFound(req, res);
        return;
      }
      res.render("event-detail", {
        title: event.name,
        currentUser: req.currentUser ?? null,
        event: await toEventView(event),
        error: null,
        cardNumber: "",
      });
    }),
  );

  app.get(
    "/organizer/events",
    asyncHandler(async (req, res) => {
      const events = await toEventViews(
        await listOrganizerEvents(req.currentUser!.id),
      );
      res.render("organizer/events", {
        title: "Meus eventos",
        currentUser: req.currentUser ?? null,
        events,
      });
    }),
  );

  app.get("/organizer/events/new", (req, res) => {
    res.render("organizer/event-new", {
      title: "Criar evento",
      currentUser: req.currentUser ?? null,
      error: null,
      values: {},
    });
  });

  app.post(
    "/organizer/events/new",
    asyncHandler(async (req, res) => {
      const values = readEventForm(req.body);
      const parsed = validateEventInput(values);
      if (!parsed.ok) {
        res.status(400).render("organizer/event-new", {
          title: "Criar evento",
          currentUser: req.currentUser ?? null,
          error: parsed.error,
          values,
        });
        return;
      }

      const event = await insertDraftEvent(req.currentUser!.id, parsed.data);
      res.redirect(`/organizer/events/${event.id}`);
    }),
  );

  app.get(
    "/organizer/events/:id",
    asyncHandler(loadOwnedEvent),
    asyncHandler(async (req, res) => {
      const event = requireOwnedEvent(req, res);
      if (!event) {
        return;
      }
      const view = await toEventView(event);
      res.render("organizer/event-manage", {
        title: "Gestão do evento",
        currentUser: req.currentUser ?? null,
        event: view,
        error: null,
        values: eventToFormValues(event),
      });
    }),
  );

  app.post(
    "/organizer/events/:id/edit",
    asyncHandler(loadOwnedEvent),
    asyncHandler(async (req, res) => {
      const owned = requireOwnedEvent(req, res);
      if (!owned) {
        return;
      }

      const values = readEventForm(req.body);
      const parsed = validateEventInput(values);

      const renderManage = async (
        status: number,
        error: string | null,
        event = owned,
      ) => {
        const view = await toEventView(event);
        res.status(status).render("organizer/event-manage", {
          title: "Gestão do evento",
          currentUser: req.currentUser ?? null,
          event: view,
          error,
          values,
        });
      };

      if (owned.status === "cancelled") {
        await renderManage(400, "Evento cancelado não pode ser editado.");
        return;
      }
      if (!parsed.ok) {
        await renderManage(400, parsed.error);
        return;
      }

      const updated = await withTransaction(async (client) => {
        const locked = await lockOwnedEvent(
          client,
          owned.id,
          req.currentUser!.id,
        );
        if (!locked) {
          return { kind: "missing" as const };
        }
        if (locked.status === "cancelled") {
          return { kind: "cancelled" as const, event: locked };
        }
        const occupied = await occupiedSeats(locked.id);
        const capacityError = rejectCapacityBelowOccupied(
          parsed.data.capacity,
          occupied,
        );
        if (capacityError) {
          return { kind: "capacity" as const, event: locked, error: capacityError };
        }
        const event = await updateEvent(client, locked.id, parsed.data);
        return { kind: "ok" as const, event };
      });

      if (updated.kind === "missing") {
        renderNotFound(req, res);
        return;
      }
      if (updated.kind === "cancelled") {
        await renderManage(
          400,
          "Evento cancelado não pode ser editado.",
          updated.event,
        );
        return;
      }
      if (updated.kind === "capacity") {
        await renderManage(400, updated.error, updated.event);
        return;
      }

      res.redirect(`/organizer/events/${updated.event.id}`);
    }),
  );

  app.post(
    "/organizer/events/:id/publish",
    asyncHandler(loadOwnedEvent),
    asyncHandler(async (req, res) => {
      const owned = requireOwnedEvent(req, res);
      if (!owned) {
        return;
      }

      if (owned.status === "cancelled") {
        const view = await toEventView(owned);
        res.status(400).render("organizer/event-manage", {
          title: "Gestão do evento",
          currentUser: req.currentUser ?? null,
          event: view,
          error: "Evento cancelado não pode ser publicado.",
          values: eventToFormValues(owned),
        });
        return;
      }

      const published = await withTransaction(async (client) => {
        const locked = await lockOwnedEvent(
          client,
          owned.id,
          req.currentUser!.id,
        );
        if (!locked) {
          return null;
        }
        if (locked.status === "cancelled") {
          return locked;
        }
        if (locked.status === "published") {
          return locked;
        }
        return publishEvent(client, locked.id);
      });

      if (!published) {
        renderNotFound(req, res);
        return;
      }
      if (published.status === "cancelled") {
        const view = await toEventView(published);
        res.status(400).render("organizer/event-manage", {
          title: "Gestão do evento",
          currentUser: req.currentUser ?? null,
          event: view,
          error: "Evento cancelado não pode ser publicado.",
          values: eventToFormValues(published),
        });
        return;
      }

      res.redirect(`/organizer/events/${published.id}`);
    }),
  );

  app.get(
    "/api/partner/events",
    asyncHandler(async (_req, res) => {
      const events = await listPublishedEvents();
      const payload = [];
      for (const event of events) {
        payload.push({
          id: event.id,
          name: event.name,
          startsAt: formatStartsAtApi(event.starts_at),
          priceCents: event.price_cents,
          availableSeats: await availableSeats(event),
        });
      }
      res.status(200).json(payload);
    }),
  );
}
