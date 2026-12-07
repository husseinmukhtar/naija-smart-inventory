import { createHash } from "node:crypto";
import { db } from "@/lib/db";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export async function checkLoginLimit(key: string) {
  const now = new Date();
  const bucket = Math.floor(now.getTime() / WINDOW_MS);
  const id = createHash("sha256").update(`${key}:${bucket}`).digest("hex");
  const limit = await db.authLimit.upsert({
    where: { id },
    create: { id, attempts: 1 },
    update: { attempts: { increment: 1 } },
  });
  await db.authLimit.deleteMany({
    where: { updatedAt: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
  });
  return limit.attempts <= MAX_ATTEMPTS;
}

export async function clearLoginLimit(key: string) {
  const bucket = Math.floor(Date.now() / WINDOW_MS);
  const id = createHash("sha256").update(`${key}:${bucket}`).digest("hex");
  await db.authLimit.deleteMany({ where: { id } });
}
