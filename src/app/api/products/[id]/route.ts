import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { assertSameOrigin, errorResponse } from "@/lib/http";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;
    const product = await db.product.findFirst({
      where: { id, businessId: session.business.id },
      include: { movements: { orderBy: { createdAt: "desc" }, take: 100 } },
    });
    if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
    if (session.role === "CASHIER") {
      return NextResponse.json({ product: { ...product, costPrice: undefined } });
    }
    return NextResponse.json({ product });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const session = await requireSession(["OWNER", "MANAGER"]);
    const { id } = await params;
    const result = await db.product.updateMany({
      where: { id, businessId: session.business.id, active: true },
      data: { active: false },
    });
    if (!result.count) return NextResponse.json({ error: "Product not found" }, { status: 404 });
    await db.auditLog.create({
      data: { businessId: session.business.id, actorId: session.user.id, action: "PRODUCT_ARCHIVED", entityType: "Product", entityId: id, details: {} },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
