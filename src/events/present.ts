import { formatStartsAtDisplay } from "../lib/datetime.js";
import { formatPriceBRL } from "../lib/money.js";
import { availableSeats, occupiedSeats } from "../lib/seats.js";
import type { EventRecord } from "./types.js";

const STATUS_LABEL: Record<EventRecord["status"], string> = {
  draft: "Rascunho",
  published: "Publicado",
  cancelled: "Cancelado",
};

export type EventView = EventRecord & {
  statusLabel: string;
  startsAtDisplay: string;
  priceDisplay: string;
  occupiedSeats: number;
  availableSeats: number;
};

export async function toEventView(event: EventRecord): Promise<EventView> {
  const occupied = await occupiedSeats(event.id);
  const available = await availableSeats(event);
  return {
    ...event,
    statusLabel: STATUS_LABEL[event.status],
    startsAtDisplay: formatStartsAtDisplay(event.starts_at),
    priceDisplay: formatPriceBRL(event.price_cents),
    occupiedSeats: occupied,
    availableSeats: available,
  };
}

export async function toEventViews(events: EventRecord[]): Promise<EventView[]> {
  const views: EventView[] = [];
  for (const event of events) {
    views.push(await toEventView(event));
  }
  return views;
}
