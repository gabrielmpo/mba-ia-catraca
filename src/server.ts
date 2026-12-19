import { createApp } from "./app.js";
import { config } from "./config.js";
import { migrate } from "./db/migrate.js";
import { pool } from "./db/pool.js";
import { seed } from "./db/seed.js";
import { startGatewayResolver } from "./purchases/gateway.js";

async function waitForDatabase(attempts = 30): Promise<void> {
  for (let i = 1; i <= attempts; i += 1) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (error) {
      if (i === attempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

async function main(): Promise<void> {
  await waitForDatabase();
  await migrate();
  await seed();

  const app = createApp();
  startGatewayResolver();
  app.listen(config.port, "0.0.0.0", () => {
    console.log(`Catraca listening on http://0.0.0.0:${config.port}`);
  });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
