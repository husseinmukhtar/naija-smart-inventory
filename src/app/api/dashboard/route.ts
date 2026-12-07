import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { startOfLagosDay } from "@/lib/dates";
import { errorResponse } from "@/lib/http";

function lagosDate(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export async function GET() {
  try {
    const session = await requireSession();
    const { business } = session;
    const canViewFinancials = session.role !== "CASHIER";
    const saleScope = canViewFinancials
      ? { businessId: business.id }
      : { businessId: business.id, recordedBy: session.user.id };
    const start = startOfLagosDay();
    const tomorrow = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(start.getTime() - 6 * 24 * 60 * 60 * 1000);
    const expensesTodayQuery = canViewFinancials
      ? db.expense.aggregate({ where: { businessId: business.id, createdAt: { gte: start, lt: tomorrow } }, _sum: { amount: true } })
      : Promise.resolve({ _sum: { amount: null } });
    const confirmedSalesQuery = canViewFinancials
      ? db.sale.aggregate({ where: { ...saleScope, status: "CONFIRMED", createdAt: { gte: start, lt: tomorrow } }, _sum: { total: true } })
      : Promise.resolve({ _sum: { total: null } });
    const unmatchedQuery = canViewFinancials
      ? db.bankTransaction.count({ where: { businessId: business.id, source: { not: "SANDBOX" }, match: null } })
      : Promise.resolve(0);
    const recentExpensesQuery = canViewFinancials
      ? db.expense.findMany({
          where: { businessId: business.id, createdAt: { gte: sevenDaysAgo } },
          select: { amount: true, createdAt: true },
        })
      : Promise.resolve([]);
    const [products, todaySales, todayExpenses, confirmedSales, pendingSales, unmatched, recentSales, recentExpenses] =
      await Promise.all([
        db.product.findMany({
          where: { businessId: business.id, active: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, sku: true, category: true, barcode: true, costPrice: true, sellingPrice: true, stock: true, lowStockAt: true },
        }),
        db.sale.aggregate({ where: { ...saleScope, createdAt: { gte: start, lt: tomorrow } }, _sum: { total: true } }),
        expensesTodayQuery,
        confirmedSalesQuery,
        db.sale.count({ where: { ...saleScope, status: { in: ["PENDING", "PARTIALLY_PAID"] } } }),
        unmatchedQuery,
        db.sale.findMany({
          where: { ...saleScope, createdAt: { gte: sevenDaysAgo } },
          select: { total: true, createdAt: true, status: true, items: { select: { quantity: true, unitCost: true } } },
        }),
        recentExpensesQuery,
      ]);

    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(sevenDaysAgo.getTime() + index * 24 * 60 * 60 * 1000);
      return {
        date: lagosDate(date),
        label: new Intl.DateTimeFormat("en-NG", { weekday: "short", timeZone: "Africa/Lagos" }).format(date),
        sales: 0,
        bankConfirmed: 0,
        discrepancy: 0,
        expenses: 0,
      };
    });
    for (const sale of recentSales) {
      const day = days.find((item) => item.date === lagosDate(sale.createdAt));
      if (day) {
        day.sales += Number(sale.total);
        if (sale.status === "CONFIRMED") day.bankConfirmed += Number(sale.total);
      }
    }
    for (const day of days) day.discrepancy = Math.max(0, day.sales - day.bankConfirmed);
    for (const expense of recentExpenses) {
      const day = days.find((item) => item.date === lagosDate(expense.createdAt));
      if (day) day.expenses += Number(expense.amount);
    }
    const visibleProducts = canViewFinancials
      ? products
      : products.map((product) => ({ ...product, costPrice: undefined }));

    return NextResponse.json({
      business: { name: business.name, currency: business.currency },
      summary: {
        todaySales: Number(todaySales._sum.total ?? 0),
        todayExpenses: canViewFinancials ? Number(todayExpenses._sum.amount ?? 0) : null,
        bankConfirmedToday: canViewFinancials ? Number(confirmedSales._sum.total ?? 0) : null,
        stockValue: canViewFinancials ? products.reduce((sum, product) => sum + Number(product.costPrice) * product.stock, 0) : null,
        estimatedProfit: canViewFinancials ? Number(todaySales._sum.total ?? 0) - Number(todayExpenses._sum.amount ?? 0) -
          recentSales.filter((sale) => sale.createdAt >= start && sale.createdAt < tomorrow)
            .reduce((sum, sale) => sum + sale.items.reduce((cost, item) => cost + Number(item.unitCost) * item.quantity, 0), 0) : null,
        pendingSales,
        unmatchedDeposits: canViewFinancials ? unmatched : 0,
      },
      products: visibleProducts,
      lowStock: visibleProducts
        .filter((product) => product.stock <= product.lowStockAt),
      chart: days,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
