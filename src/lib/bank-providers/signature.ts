import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyTimestampedHmac(input: {
  rawBody: string;
  signature: string;
  timestamp: string;
  secret: string;
  now?: number;
}) {
  const timestampSeconds = Number(input.timestamp);
  if (
    !input.secret ||
    !/^\d{10}$/.test(input.timestamp) ||
    !Number.isFinite(timestampSeconds) ||
    Math.abs((input.now ?? Date.now()) - timestampSeconds * 1000) > 5 * 60 * 1000 ||
    !/^[a-f0-9]{64}$/i.test(input.signature)
  ) return false;

  const expected = createHmac("sha256", input.secret)
    .update(`${input.timestamp}.${input.rawBody}`)
    .digest();
  const received = Buffer.from(input.signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
