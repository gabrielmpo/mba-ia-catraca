import pg from "pg";
import { config } from "../config.js";

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  // 30 concurrent purchases each hold a client for the R07 transaction.
  max: 40,
  connectionTimeoutMillis: 10000,
});
