import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { prepareDatabase } from "./helpers.js";

describe("wave 0 smoke", () => {
  const app = createApp();

  beforeAll(async () => {
    await prepareDatabase();
  });

  it("GET /health returns 200 ok", async () => {
    const response = await request(app).get("/health");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("GET / renders the Catraca home page", async () => {
    const response = await request(app).get("/");
    expect(response.status).toBe(200);
    expect(response.text).toContain("Catraca");
  });
});
