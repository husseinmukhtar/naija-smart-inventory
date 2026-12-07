import { describe, expect, it } from "vitest";
import { uniqueReferenceCandidate } from "@/lib/reconciliation-match";

describe("uniqueReferenceCandidate", () => {
  const sales = [{ reference: "NS-ABC" }, { reference: "NS-OTHER" }];

  it("matches an exact reference without case sensitivity", () => {
    expect(uniqueReferenceCandidate("ns-abc", sales)).toBe(sales[0]);
  });

  it("does not match on amount-like or missing references", () => {
    expect(uniqueReferenceCandidate(null, sales)).toBeNull();
    expect(uniqueReferenceCandidate("", sales)).toBeNull();
    expect(uniqueReferenceCandidate("12500", sales)).toBeNull();
  });

  it("refuses ambiguous duplicate references", () => {
    expect(uniqueReferenceCandidate("NS-ABC", [...sales, { reference: "ns-abc" }])).toBeNull();
  });
});
