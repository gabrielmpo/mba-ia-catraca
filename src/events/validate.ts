import {
  formatStartsAtInput,
  isStrictlyFuture,
  parseStartsAt,
} from "../lib/datetime.js";
import { formatPriceInput, parsePriceToCents } from "../lib/money.js";
import type { EventFormValues, EventRecord, ParsedEventInput } from "./types.js";

export function readEventForm(body: unknown): EventFormValues {
  const source =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  return {
    name: String(source.name ?? "").trim(),
    startsAt: String(source.startsAt ?? "").trim(),
    location: String(source.location ?? "").trim(),
    capacity: String(source.capacity ?? "").trim(),
    price: String(source.price ?? "").trim(),
  };
}

export function eventToFormValues(event: EventRecord): EventFormValues {
  return {
    name: event.name,
    startsAt: formatStartsAtInput(event.starts_at),
    location: event.location,
    capacity: String(event.capacity),
    price: formatPriceInput(event.price_cents),
  };
}

export function parseCapacity(input: string): number | null {
  if (!/^[0-9]+$/.test(input)) {
    return null;
  }
  const capacity = Number(input);
  if (!Number.isInteger(capacity) || capacity < 1) {
    return null;
  }
  return capacity;
}

export function validateEventInput(
  values: EventFormValues,
  now = new Date(),
): { ok: true; data: ParsedEventInput } | { ok: false; error: string } {
  if (
    !values.name ||
    !values.startsAt ||
    !values.location ||
    !values.capacity ||
    !values.price
  ) {
    return {
      ok: false,
      error: "Preencha nome, data, local, lotação e preço.",
    };
  }

  const startsAt = parseStartsAt(values.startsAt);
  if (!startsAt) {
    return { ok: false, error: "Informe uma data e hora válidas." };
  }
  if (!isStrictlyFuture(startsAt, now)) {
    return {
      ok: false,
      error: "A data do evento precisa estar no futuro.",
    };
  }

  const capacity = parseCapacity(values.capacity);
  if (capacity === null) {
    return {
      ok: false,
      error: "A lotação precisa ser um número inteiro maior ou igual a 1.",
    };
  }

  const priceCents = parsePriceToCents(values.price);
  if (priceCents === null) {
    return {
      ok: false,
      error: "O preço precisa ser maior que zero.",
    };
  }

  return {
    ok: true,
    data: {
      name: values.name,
      startsAt,
      location: values.location,
      capacity,
      priceCents,
    },
  };
}

export function rejectCapacityBelowOccupied(
  capacity: number,
  occupied: number,
): string | null {
  if (capacity < occupied) {
    return "A lotação não pode ser menor que as vagas já ocupadas.";
  }
  return null;
}
