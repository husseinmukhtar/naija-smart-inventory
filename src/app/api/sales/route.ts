import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { errorResponse, assertSameOrigin } from "@/lib/http";
import { saleSchema } from "@/lib/schemas";

export async function GET() {
  try {
    const session = await requireSession();
    const sales = await db.sale.findMany({
      where: session.role === "CASHIER"
        ? { businessId: session.business.id, recordedBy: session.user.id }
        : { businessId: session.business.id },
      include: { items: { include: { product: { select: { name: true, sku: true } } } }, matches: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return NextResponse.json({
      sales: session.role === "CASHIER"
        ? sales.map((sale) => ({
            ...sale,
            items: sale.items.map((item) => ({ ...item, unitCost: undefined })),
          }))
        : sales,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession(["OWNER", "MANAGER", "CASHIER"]);
    const input = saleSchema.parse(await request.json());
    const quantities = new Map<string, number>();
    for (const item of input.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    const reference = `NS-${new Date().toISOString().slice(2, 10).replaceAll("-", "")}-${randomUUID().slice(0, 8).toUpperCase()}`;

    const sale = await db.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { businessId: session.business.id, active: true, id: { in: [...quantities.keys()] } },
      });
      if (products.length !== quantities.size) throw new Response("One or more products are unavailable", { status: 400 });
      const items = products.map((product) => ({
        product,
        quantity: quantities.get(product.id)!,
      }));
      for (const item of items) {
        const result = await tx.product.updateMany({
          where: { id: item.product.id, businessId: session.business.id, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });
        if (!result.count) throw new Response(`Insufficient stock for ${item.product.name}`, { status: 409 });
      }
      const total = items.reduce(
        (sum, item) => sum.plus(new Prisma.Decimal(item.product.sellingPrice).mul(item.quantity)),
        new Prisma.Decimal(0),
      );
      const created = await tx.sale.create({
        data: {
          businessId: session.business.id,
          reference,
          total,
          paymentMethod: input.paymentMethod,
          customerName: input.customerName || null,
          recordedBy: session.user.id,
          items: {
            create: items.map(({ product, quantity }) => ({
              productId: product.id,
              quantity,
              unitPrice: product.sellingPrice,
              unitCost: product.costPrice,
            })),
          },
        },
        include: { items: { include: { product: { select: { name: true } } } }, matches: true },
      });
      await tx.stockMovement.createMany({
        data: items.map(({ product, quantity }) => ({
          businessId: session.business.id,
          productId: product.id,
          quantity: -quantity,
          reason: "Sale",
          reference,
        })),
      });
      await tx.auditLog.create({
        data: { businessId: session.business.id, actorId: session.user.id, action: "SALE_RECORDED", entityType: "Sale", entityId: created.id, details: { reference, total: total.toString() } },
      });
      return created;
    });
    const responseSale = session.role === "CASHIER"
      ? { ...sale, items: sale.items.map((item) => ({ ...item, unitCost: undefined })) }
      : sale;
    return NextResponse.json({ sale: responseSale }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
