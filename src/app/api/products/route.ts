import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { errorResponse, assertSameOrigin } from "@/lib/http";
import { productSchema } from "@/lib/schemas";

export async function GET() {
  try {
    const session = await requireSession();
    const products = await db.product.findMany({
      where: { businessId: session.business.id, active: true },
      orderBy: { name: "asc" },
    });
    return NextResponse.json({
      products: session.role === "CASHIER"
        ? products.map((product) => ({ ...product, costPrice: undefined }))
        : products,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession(["OWNER", "MANAGER"]);
    const input = productSchema.parse(await request.json());
    const product = await db.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: { ...input, businessId: session.business.id, barcode: input.barcode || null },
      });
      if (input.stock > 0) {
        await tx.stockMovement.create({
          data: { businessId: session.business.id, productId: created.id, quantity: input.stock, reason: "Opening stock" },
        });
      }
      await tx.auditLog.create({
        data: { businessId: session.business.id, actorId: session.user.id, action: "PRODUCT_CREATED", entityType: "Product", entityId: created.id, details: { sku: created.sku } },
      });
      return created;
    });
    return NextResponse.json({ product }, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json({ error: "That SKU already exists in this business" }, { status: 409 });
    }
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const id = typeof body.id === "string" ? body.id : "";
    const input = productSchema.parse(body.product);
    const current = await db.product.findFirst({ where: { id, businessId: session.business.id, active: true } });
    if (!current) return NextResponse.json({ error: "Product not found" }, { status: 404 });

    const product = await db.$transaction(async (tx) => {
      const updated = await tx.product.update({
        where: { id },
        data: { ...input, barcode: input.barcode || null },
      });
      const delta = input.stock - current.stock;
      if (delta !== 0) {
        await tx.stockMovement.create({
          data: { businessId: session.business.id, productId: id, quantity: delta, reason: "Manual stock adjustment" },
        });
      }
      await tx.auditLog.create({
        data: { businessId: session.business.id, actorId: session.user.id, action: "PRODUCT_UPDATED", entityType: "Product", entityId: id, details: { stockDelta: delta } },
      });
      return updated;
    });
    return NextResponse.json({ product });
  } catch (error) {
    return errorResponse(error);
  }
}
