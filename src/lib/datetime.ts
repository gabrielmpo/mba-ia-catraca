const OFFSET = "-03:00";
const OFFSET_MS = -3 * 60 * 60 * 1000;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function brazilParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const shifted = new Date(date.getTime() + OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

/**
 * Parse a datetime-local value as America/Sao_Paulo wall time (offset -03:00).
 * Returns null when the input is missing or not a real calendar instant.
 */
export function parseStartsAt(input: string): Date | null {
  const trimmed = input.trim();
  const match = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/,
  );
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? "00");
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${pad(second)}${OFFSET}`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const parts = brazilParts(date);
  if (
    parts.year !== year ||
    parts.month !== month ||
    parts.day !== day ||
    parts.hour !== hour ||
    parts.minute !== minute ||
    parts.second !== second
  ) {
    return null;
  }
  return date;
}

/** API / contract form: ISO-8601 with offset -03:00. */
export function formatStartsAtApi(date: Date): string {
  const parts = brazilParts(date);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}${OFFSET}`;
}

/** Value for <input type="datetime-local"> in -03:00. */
export function formatStartsAtInput(date: Date): string {
  const parts = brazilParts(date);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function formatStartsAtDisplay(date: Date): string {
  return date.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });
}

/** R01: startsAt must be strictly in the future. */
export function isStrictlyFuture(date: Date, now = new Date()): boolean {
  return date.getTime() > now.getTime();
}
