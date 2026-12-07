import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyTimestampedHmac } from "@/lib/bank-providers/signature";

describe("provider webhook signature verification", () => {
  it("accepts a valid recent signature and rejects changed or replayed payloads", () => {
    const now = 1_800_000_000_000;
    const timestamp = String(Math.floor(now / 1000));
    const rawBody = '{"id":"txn-1"}';
    const signature = createHmac("sha256", "test-secret")
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");

    expect(verifyTimestampedHmac({ rawBody, signature, timestamp, secret: "test-secret", now })).toBe(true);
    expect(verifyTimestampedHmac({ rawBody: "{}", signature, timestamp, secret: "test-secret", now })).toBe(false);
    expect(verifyTimestampedHmac({ rawBody, signature, timestamp, secret: "test-secret", now: now + 600_000 })).toBe(false);
  });
});
