import { NextResponse } from "next/server";
import { ZodError } from "zod";

export async function errorResponse(error: unknown) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }
  if (error instanceof Response) {
    return NextResponse.json({ error: await error.text() }, { status: error.status });
  }
  console.error(error);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const expectedOrigin = process.env.APP_URL
    ? new URL(process.env.APP_URL).origin
    : new URL(request.url).origin;
  if (
    (origin && new URL(origin).origin !== expectedOrigin) ||
    (!origin && process.env.NODE_ENV === "production")
  ) {
    throw new Response("Invalid request origin", { status: 403 });
  }
}
