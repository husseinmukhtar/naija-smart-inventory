import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { assertSameOrigin, errorResponse } from "@/lib/http";
import { refreshSaleStatus } from "@/lib/reconciliation";
import { z } from "zod";

const matchSchema = z.object({
  saleId: z.string().min(1),
  transactionId: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession(["OWNER", "MANAGER", "ACCOUNTANT"]);
    const input = matchSchema.parse(await request.json());
    const result = await db.$transaction(async (tx) => {
      const [sale, transaction] = await Promise.all([
        tx.sale.findFirst({
          where: { id: input.saleId, businessId: session.business.id, status: { notIn: ["DISPUTED", "REFUNDED"] } },
          include: { matches: true },
        }),
        tx.bankTransaction.findFirst({
          where: { id: input.transactionId, businessId: session.business.id },
          include: { match: true },
        }),
      ]);
      if (!sale || !transaction) throw new Response("Sale or bank transaction not found", { status: 404 });
      if (transaction.source === "SANDBOX") {
        throw new Response("Sandbox transactions are not bank evidence and cannot be matched", { status: 409 });
      }
      if (transaction.match || Number(transaction.amount) <= 0) {
        throw new Response("This transaction is already matched or is not a deposit", { status: 409 });
      }
      const allocated = sale.matches.reduce((sum, match) => sum.plus(match.amount), new Prisma.Decimal(0));
      const remaining = new Prisma.Decimal(sale.total).minus(allocated);
      if (remaining.lessThanOrEqualTo(0) || new Prisma.Decimal(transaction.amount).greaterThan(remaining)) {
        throw new Response("Transaction amount must not exceed the sale's remaining balance", { status: 409 });
      }
      await tx.reconciliationMatch.create({
        data: {
          saleId: sale.id,
          bankTransactionId: transaction.id,
          amount: transaction.amount,
          method: "MANUAL_REVIEW",
          matchedBy: session.user.id,
        },
      });
      await tx.auditLog.create({
        data: {
          businessId: session.business.id,
          actorId: session.user.id,
          action: "BANK_TRANSACTION_MATCHED",
          entityType: "ReconciliationMatch",
          entityId: transaction.id,
          details: { saleReference: sale.reference, amount: transaction.amount.toString() },
        },
      });
      return sale.id;
    });
    await refreshSaleStatus(result);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
