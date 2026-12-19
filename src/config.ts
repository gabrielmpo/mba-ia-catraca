export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl:
    process.env.DATABASE_URL ??
    "postgres://catraca:catraca@localhost:5432/catraca",
  sessionSecret: process.env.SESSION_SECRET ?? "catraca-dev-session-secret",
  partnerApiKey: process.env.PARTNER_API_KEY ?? "catraca-partner-key-dev",
  gatewayDelayScale: Number(process.env.GATEWAY_DELAY_SCALE ?? 1),
};
