export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl:
    process.env.DATABASE_URL ??
    "postgres://catraca:catraca@localhost:5432/catraca",
  sessionSecret: process.env.SESSION_SECRET ?? "catraca-dev-session-secret",
  partnerApiKey: process.env.PARTNER_API_KEY ?? "catraca-partner-key-dev",
  gatewayDelayScale: parseGatewayDelayScale(process.env.GATEWAY_DELAY_SCALE),
};

function parseGatewayDelayScale(raw: string | undefined): number {
  const value = Number(raw ?? 1);
  if (!Number.isFinite(value) || value < 0) {
    return 1;
  }
  return value;
}
