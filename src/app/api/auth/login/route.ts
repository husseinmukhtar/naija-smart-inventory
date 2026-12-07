import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { createSession, sessionCookie } from "@/lib/auth";
import { assertSameOrigin, errorResponse } from "@/lib/http";
import { loginSchema } from "@/lib/schemas";
import { checkLoginLimit, clearLoginLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = loginSchema.parse(await request.json());
    const email = input.email.toLowerCase();
    const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const ipLimitKey = `login-ip:${forwardedFor}`;
    const emailLimitKey = `login-email:${email}`;
    if (!(await checkLoginLimit(ipLimitKey)) || !(await checkLoginLimit(emailLimitKey))) {
      return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });
    }

    const user = await db.user.findUnique({ where: { email } });
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) {
      return NextResponse.json({ error: "Email or password is incorrect" }, { status: 401 });
    }
    await Promise.all([clearLoginLimit(ipLimitKey), clearLoginLimit(emailLimitKey)]);
    const token = await createSession(user.id);
    const response = NextResponse.json({ name: user.name, email: user.email });
    response.cookies.set(sessionCookie(token));
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
