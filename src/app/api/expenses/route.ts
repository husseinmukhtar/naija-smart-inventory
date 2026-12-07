import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { errorResponse, assertSameOrigin } from "@/lib/http";
import { expenseSchema } from "@/lib/schemas";

export async function GET() {
  try {
    const { business } = await requireSession(["OWNER", "MANAGER", "ACCOUNTANT"]);
    const expenses = await db.expense.findMany({
      where: { businessId: business.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return NextResponse.json({ expenses });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession(["OWNER", "MANAGER", "ACCOUNTANT"]);
    const input = expenseSchema.parse(await request.json());
    const expense = await db.$transaction(async (tx) => {
      const created = await tx.expense.create({
        data: { ...input, businessId: session.business.id, recordedBy: session.user.id },
      });
      await tx.auditLog.create({
        data: { businessId: session.business.id, actorId: session.user.id, action: "EXPENSE_RECORDED", entityType: "Expense", entityId: created.id, details: { amount: input.amount } },
      });
      return created;
    });
    return NextResponse.json({ expense }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
