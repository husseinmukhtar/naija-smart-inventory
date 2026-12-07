import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { assertSameOrigin, errorResponse } from "@/lib/http";
import { registerSchema } from "@/lib/schemas";
import { createSession, sessionCookie } from "@/lib/auth";
import { checkLoginLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = registerSchema.parse(await request.json());
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    if (!(await checkLoginLimit(`register-ip:${ip}`))) {
      return NextResponse.json({ error: "Too many registration attempts. Try again in 15 minutes." }, { status: 429 });
    }
    const email = input.email.toLowerCase();
    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await db.user.create({
      data: {
        name: input.name,
        email,
        passwordHash,
        memberships: {
          create: {
            role: "OWNER",
            business: { create: { name: input.businessName, phone: input.phone } },
          },
        },
      },
    });
    const token = await createSession(user.id);
    const response = NextResponse.json({ name: user.name, email: user.email }, { status: 201 });
    response.cookies.set(sessionCookie(token));
    return response;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
    }
    return errorResponse(error);
  }
}
