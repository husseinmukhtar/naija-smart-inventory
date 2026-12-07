import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";

describe("parseCsv", () => {
  it("handles quoted commas, escaped quotes, and CRLF rows", () => {
    expect(parseCsv('date,description,amount\r\n2026-12-01,"Transfer, POS ""settlement""",1200\r\n')).toEqual([
      ["date", "description", "amount"],
      ["2026-12-01", 'Transfer, POS "settlement"', "1200"],
    ]);
  });

  it("rejects malformed quoted fields", () => {
    expect(() => parseCsv('date,description\n2026-12-01,"missing quote')).toThrow("unclosed quoted field");
  });
});
