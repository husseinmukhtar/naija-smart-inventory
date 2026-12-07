import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { errorResponse } from "@/lib/http";

export async function GET() {
  try {
    const { business } = await requireSession(["OWNER", "MANAGER", "ACCOUNTANT"]);
    const [sales, transactions] = await Promise.all([
      db.sale.findMany({
        where: { businessId: business.id },
        include: { matches: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      db.bankTransaction.findMany({
        where: { businessId: business.id },
        include: { match: true },
        orderBy: { transactionDate: "desc" },
        take: 100,
      }),
    ]);
    const unmatched = transactions.filter((transaction) => !transaction.match && transaction.source !== "SANDBOX");
    const deposits = transactions.filter((transaction) => Number(transaction.amount) > 0);
    const confirmedTotal = sales
      .filter((sale) => sale.status === "CONFIRMED")
      .reduce((sum, sale) => sum + Number(sale.total), 0);
    return NextResponse.json({
      sales,
      transactions,
      summary: {
        recordedSales: sales.reduce((sum, sale) => sum + Number(sale.total), 0),
        bankConfirmedSales: confirmedTotal,
        unmatchedDeposits: unmatched.filter((transaction) => Number(transaction.amount) > 0).length,
        unpaidSales: sales.filter((sale) => sale.status === "PENDING" || sale.status === "PARTIALLY_PAID").length,
        reconciliationRate: sales.length
          ? Math.round((sales.filter((sale) => sale.status === "CONFIRMED").length / sales.length) * 100)
          : 0,
        deposits: deposits.length,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
