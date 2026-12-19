import { describe, expect, it } from "vitest";
import {
  cancellationRejection,
  ticketStatusAfterEventCancel,
} from "../src/cancellation/cancel.js";

describe("F05 unit cancellation rules", () => {
  it("allows cancellation only for published events (R11)", () => {
    expect(cancellationRejection("published")).toBeNull();
    expect(cancellationRejection("draft")).toBe("not_published");
    expect(cancellationRejection("cancelled")).toBe("already_cancelled");
  });

  it("maps pending to cancelled and confirmed to refunded; declined stays declined", () => {
    expect(ticketStatusAfterEventCancel("pending")).toBe("cancelled");
    expect(ticketStatusAfterEventCancel("confirmed")).toBe("refunded");
    expect(ticketStatusAfterEventCancel("declined")).toBe("declined");
    expect(ticketStatusAfterEventCancel("cancelled")).toBe("cancelled");
    expect(ticketStatusAfterEventCancel("refunded")).toBe("refunded");
  });
});
