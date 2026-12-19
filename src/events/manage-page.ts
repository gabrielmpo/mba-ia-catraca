import type { Request, Response } from "express";
import { loadDashboardView } from "../dashboard/present.js";
import { toEventView } from "./present.js";
import type { EventFormValues, EventRecord } from "./types.js";
import { eventToFormValues } from "./validate.js";

export async function renderEventManagePage(
  req: Request,
  res: Response,
  event: EventRecord,
  options: {
    status?: number;
    error?: string | null;
    values?: EventFormValues;
    checkinMessage?: string | null;
  } = {},
): Promise<void> {
  const view = await toEventView(event);
  const dashboard = await loadDashboardView(event);
  res.status(options.status ?? 200).render("organizer/event-manage", {
    title: "Gestão do evento",
    currentUser: req.currentUser ?? null,
    event: view,
    error: options.error ?? null,
    values: options.values ?? eventToFormValues(event),
    checkinMessage: options.checkinMessage ?? null,
    dashboard,
  });
}
