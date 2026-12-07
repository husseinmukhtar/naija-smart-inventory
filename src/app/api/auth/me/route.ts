import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { errorResponse } from "@/lib/http";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ user: null }, { status: 401 });
    return NextResponse.json({
      user: { name: session.user.name, email: session.user.email },
      business: { id: session.business.id, name: session.business.name },
      role: session.role,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
