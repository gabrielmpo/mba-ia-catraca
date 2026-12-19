import { pool } from "../db/pool.js";
import { config } from "../config.js";

export type GatewayOutcome = "approved" | "declined";

export type GatewayDecision = {
  outcome: GatewayOutcome;
  delayMs: number;
};

const FAST_MIN_MS = 2000;
const FAST_MAX_MS = 5000;
const SLOW_MIN_MS = 30000;
const SLOW_MAX_MS = 40000;
const RESOLVER_INTERVAL_MS = 250;

export function isSixteenDigitCard(cardNumber: string): boolean {
  return /^\d{16}$/.test(cardNumber);
}

function randomInRange(minMs: number, maxMs: number): number {
  return minMs + Math.random() * (maxMs - minMs);
}

/**
 * Simulated gateway (R08). Decision uses the last 4 digits of a 16-digit card.
 * delayMs = randomInRange * GATEWAY_DELAY_SCALE.
 */
export function decideGateway(
  cardNumber: string,
  scale = config.gatewayDelayScale,
): GatewayDecision {
  const suffix = cardNumber.slice(-4);
  let outcome: GatewayOutcome = "declined";
  let minMs = FAST_MIN_MS;
  let maxMs = FAST_MAX_MS;

  if (suffix === "0001") {
    outcome = "approved";
  } else if (suffix === "0002") {
    outcome = "declined";
  } else if (suffix === "0003") {
    outcome = "approved";
    minMs = SLOW_MIN_MS;
    maxMs = SLOW_MAX_MS;
  } else if (suffix === "0004") {
    outcome = "declined";
    minMs = SLOW_MIN_MS;
    maxMs = SLOW_MAX_MS;
  }

  return {
    outcome,
    delayMs: Math.round(randomInRange(minMs, maxMs) * scale),
  };
}

/**
 * Apply due gateway results. The `status = 'pending'` guard keeps a late
 * response from changing cancelled/refunded tickets (F05).
 */
export async function resolveDueTickets(): Promise<number> {
  const result = await pool.query(
    `UPDATE tickets
     SET status = CASE WHEN gateway_outcome = 'approved' THEN 'confirmed' ELSE 'declined' END
     WHERE status = 'pending' AND gateway_due_at <= now()`,
  );
  return result.rowCount ?? 0;
}

let resolverTimer: ReturnType<typeof setInterval> | null = null;

export function startGatewayResolver(): void {
  if (resolverTimer) {
    return;
  }
  resolverTimer = setInterval(() => {
    void resolveDueTickets().catch((error: unknown) => {
      console.error(error);
    });
  }, RESOLVER_INTERVAL_MS);
  resolverTimer.unref();
}

export function stopGatewayResolver(): void {
  if (!resolverTimer) {
    return;
  }
  clearInterval(resolverTimer);
  resolverTimer = null;
}
