/**
 * Parse a price typed in reais (`100,00`, `100.00` or `100`) into cents.
 * Returns null when the value is missing, non-numeric, zero or negative.
 */
export function parsePriceToCents(input: string): number | null {
  const trimmed = input.trim().replace(/\s/g, "");
  if (!trimmed) {
    return null;
  }

  let normalized = trimmed;
  if (normalized.includes(",") && normalized.includes(".")) {
    normalized = normalized.replace(/\./g, "").replace(",", ".");
  } else if (normalized.includes(",")) {
    normalized = normalized.replace(",", ".");
  }

  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }

  const reais = Number(normalized);
  if (!Number.isFinite(reais) || reais <= 0) {
    return null;
  }

  const cents = Math.round(reais * 100);
  if (!Number.isInteger(cents) || cents <= 0) {
    return null;
  }
  return cents;
}

export function formatPriceBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function formatPriceInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}
