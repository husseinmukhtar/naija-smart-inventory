import { MatchMethod, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { uniqueReferenceCandidate } from "@/lib/reconciliation-match";

export async function refreshSaleStatus(saleId: string) {
  const sale = await db.sale.findUnique({
    where: { id: saleId },
    include: { matches: true },
  });
  if (!sale || sale.status === "DISPUTED" || sale.status === "REFUNDED") return;
  const paid = sale.matches.reduce((total, match) => total + Number(match.amount), 0);
  const status =
    paid >= Number(sale.total)
      ? "CONFIRMED"
      : paid > 0
        ? "PARTIALLY_PAID"
        : "PENDING";
  await db.sale.update({ where: { id: saleId }, data: { status } });
}

export async function matchByReference(
  businessId: string,
  transactionId: string,
  actorId = "SYSTEM",
) {
  const transaction = await db.bankTransaction.findFirst({
    where: { id: transactionId, businessId },
    include: { match: true },
  });
  if (
    !transaction ||
    transaction.source === "SANDBOX" ||
    transaction.match ||
    transaction.amount.lessThanOrEqualTo(0)
  ) return null;
  const reference = transaction.reference?.trim().toUpperCase();
  if (!reference) return null;

  const candidates = await db.sale.findMany({
    where: { businessId, reference, status: { notIn: ["DISPUTED", "REFUNDED"] } },
    include: { matches: true },
  });
  const sale = uniqueReferenceCandidate(reference, candidates);
  if (!sale) return null;
  const paymentDate = transaction.transactionDate.getTime();
  const saleDate = sale.createdAt.getTime();
  if (paymentDate < saleDate - 24 * 60 * 60 * 1000 || paymentDate > saleDate + 30 * 24 * 60 * 60 * 1000) return null;
  const allocated = sale.matches.reduce((sum, match) => sum.plus(match.amount), new Prisma.Decimal(0));
  const remaining = new Prisma.Decimal(sale.total).minus(allocated);
  if (remaining.lessThanOrEqualTo(0) || transaction.amount.greaterThan(remaining)) return null;

  const amount = transaction.amount;
  await db.$transaction(async (tx) => {
    await tx.reconciliationMatch.create({
      data: {
        saleId: sale.id,
        bankTransactionId: transaction.id,
        amount,
        method: MatchMethod.REFERENCE,
        matchedBy: actorId,
      },
    });
    await tx.auditLog.create({
      data: {
        businessId,
        actorId,
        action: "BANK_TRANSACTION_AUTO_MATCHED",
        entityType: "ReconciliationMatch",
        entityId: transaction.id,
        details: { saleReference: sale.reference, amount: amount.toString(), rule: "UNIQUE_EXACT_REFERENCE" },
      },
    });
  });
  await refreshSaleStatus(sale.id);
  return { saleId: sale.id, amount: amount.toNumber() };
}
