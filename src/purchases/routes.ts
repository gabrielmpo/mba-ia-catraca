import type { Express, NextFunction, Request, Response } from "express";
import { requireAuth, requireRole } from "../auth/middleware.js";
import { findPublishedEventById } from "../events/store.js";
import { toEventView } from "../events/present.js";
import { renderNotFound, routeId } from "../events/owned.js";
import { createPurchase } from "./create.js";
import {
  findTicketById,
  listTicketsForUser,
  TICKET_STATUS_LABEL,
} from "./store.js";

function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
}

function routeParam(req: Request, name: string): string {
  const raw = req.params[name];
  return Array.isArray(raw) ? (raw[0] ?? "") : String(raw ?? "");
}

function readBodyString(body: unknown, field: string): string {
  if (typeof body !== "object" || body === null) {
    return "";
  }
  const value = (body as Record<string, unknown>)[field];
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return String(value ?? "");
}

async function renderEventDetail(
  req: Request,
  res: Response,
  eventId: string,
  options: { status?: number; error?: string | null; cardNumber?: string } = {},
): Promise<void> {
  const event = await findPublishedEventById(eventId);
  if (!event) {
    renderNotFound(req, res);
    return;
  }
  res.status(options.status ?? 200).render("event-detail", {
    title: event.name,
    currentUser: req.currentUser ?? null,
    event: await toEventView(event),
    error: options.error ?? null,
    cardNumber: options.cardNumber ?? "",
  });
}

export function registerPurchaseRoutes(app: Express): void {
  app.post(
    "/events/:id/purchase",
    requireAuth,
    requireRole("participant"),
    asyncHandler(async (req, res) => {
      const eventId = routeId(req);
      const cardNumber = readBodyString(req.body, "cardNumber");
      const user = req.currentUser!;

      const result = await createPurchase({
        eventId,
        buyerEmail: user.email,
        cardNumber,
        userId: user.id,
        channel: "storefront",
      });

      if (!result.ok && result.error === "invalid_request") {
        await renderEventDetail(req, res, eventId, {
          status: 400,
          error: "Informe um cartão com 16 dígitos.",
          cardNumber,
        });
        return;
      }
      if (!result.ok && result.error === "event_not_available") {
        renderNotFound(req, res);
        return;
      }
      if (!result.ok && result.error === "sold_out") {
        await renderEventDetail(req, res, eventId, {
          status: 409,
          error: "Ingressos esgotados",
          cardNumber,
        });
        return;
      }

      res.redirect("/my-tickets");
    }),
  );

  app.get(
    "/my-tickets",
    requireAuth,
    requireRole("participant"),
    asyncHandler(async (req, res) => {
      const tickets = await listTicketsForUser(req.currentUser!.id);
      res.render("my-tickets", {
        title: "Meus ingressos",
        currentUser: req.currentUser ?? null,
        tickets: tickets.map((ticket) => ({
          ...ticket,
          statusLabel: TICKET_STATUS_LABEL[ticket.status],
        })),
      });
    }),
  );

  app.post(
    "/api/partner/events/:eventId/purchases",
    asyncHandler(async (req, res) => {
      const eventId = routeParam(req, "eventId");
      const buyerEmail = readBodyString(req.body, "buyerEmail");
      const cardNumber = readBodyString(req.body, "cardNumber");

      const result = await createPurchase({
        eventId,
        buyerEmail,
        cardNumber,
        userId: null,
        channel: "partner",
      });

      if (!result.ok && result.error === "invalid_request") {
        res.status(422).json({ error: "invalid_request" });
        return;
      }
      if (!result.ok && result.error === "event_not_available") {
        res.status(404).json({ error: "event_not_available" });
        return;
      }
      if (!result.ok && result.error === "sold_out") {
        res.status(409).json({ error: "sold_out" });
        return;
      }
      if (!result.ok) {
        res.status(500).json({ error: "internal_error" });
        return;
      }

      res.status(202).json({
        ticketId: result.ticket.id,
        code: result.ticket.code,
        status: "pending",
      });
    }),
  );

  app.get(
    "/api/partner/tickets/:ticketId",
    asyncHandler(async (req, res) => {
      const ticketId = routeParam(req, "ticketId");
      const ticket = await findTicketById(ticketId);
      if (!ticket) {
        res.status(404).json({ error: "ticket_not_found" });
        return;
      }
      res.status(200).json({
        ticketId: ticket.id,
        code: ticket.code,
        eventId: ticket.event_id,
        status: ticket.status,
        checkedIn: ticket.checked_in,
      });
    }),
  );
}
