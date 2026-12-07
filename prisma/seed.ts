import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";

async function main() {
  const demoPassword = process.env.DEMO_PASSWORD;
  if (!demoPassword || demoPassword.length < 10) {
    throw new Error("Set DEMO_PASSWORD to at least 10 characters before seeding.");
  }
  const passwordHash = await bcrypt.hash(demoPassword, 12);
  const user = await db.user.upsert({
    where: { email: "owner@naijastock.demo" },
    update: { passwordHash, name: "Demo Owner" },
    create: {
      name: "Demo Owner",
      email: "owner@naijastock.demo",
      passwordHash,
      memberships: {
        create: {
          role: "OWNER",
          business: { create: { name: "ShopMarket Demo Store", phone: "+234 800 000 0000" } },
        },
      },
    },
    include: { memberships: { include: { business: true } } },
  });
  const membership = user.memberships[0];
  if (!membership) throw new Error("Demo owner has no business membership.");
  const businessId = membership.businessId;

  const products = [
    { name: "Golden Penny Pasta 500g", sku: "FD-PASTA-001", category: "Food & groceries", costPrice: 950, sellingPrice: 1200, stock: 5, lowStockAt: 10 },
    { name: "Peak Milk 400g", sku: "FD-MILK-002", category: "Food & groceries", costPrice: 3850, sellingPrice: 4400, stock: 23, lowStockAt: 8 },
    { name: "Dettol Antiseptic 250ml", sku: "PH-DET-003", category: "Health & personal care", costPrice: 2150, sellingPrice: 2700, stock: 15, lowStockAt: 5 },
    { name: "Power Oil 1L", sku: "FD-OIL-004", category: "Food & groceries", costPrice: 5400, sellingPrice: 6200, stock: 12, lowStockAt: 5 },
    { name: "Indomie Chicken 70g", sku: "FD-NOD-005", category: "Food & groceries", costPrice: 220, sellingPrice: 300, stock: 60, lowStockAt: 20 },
  ];
  for (const product of products) {
    await db.product.upsert({
      where: { businessId_sku: { businessId, sku: product.sku } },
      update: product,
      create: { ...product, businessId },
    });
  }

  const pasta = await db.product.findUniqueOrThrow({ where: { businessId_sku: { businessId, sku: "FD-PASTA-001" } } });
  const milk = await db.product.findUniqueOrThrow({ where: { businessId_sku: { businessId, sku: "FD-MILK-002" } } });
  await db.stockMovement.createMany({
    skipDuplicates: true,
    data: [
      { id: "demo-stock-pasta-opening", businessId, productId: pasta.id, quantity: 7, reason: "Opening stock" },
      { id: "demo-stock-pasta-sale", businessId, productId: pasta.id, quantity: -2, reason: "Sale", reference: "DEMO-SALE-001" },
      { id: "demo-stock-milk-opening", businessId, productId: milk.id, quantity: 24, reason: "Opening stock" },
      { id: "demo-stock-milk-sale", businessId, productId: milk.id, quantity: -1, reason: "Sale", reference: "DEMO-SALE-001" },
    ],
  });
  const saleReference = "DEMO-SALE-001";
  await db.sale.upsert({
    where: { reference: saleReference },
    update: {},
    create: {
      businessId,
      reference: saleReference,
      total: 6800,
      paymentMethod: "BANK_TRANSFER",
      customerName: "Demo customer",
      recordedBy: user.id,
      status: "PENDING",
      items: {
        create: [
          { productId: milk.id, quantity: 1, unitPrice: 4400, unitCost: 3850 },
          { productId: pasta.id, quantity: 2, unitPrice: 1200, unitCost: 950 },
        ],
      },
    },
  });
  await db.bankTransaction.upsert({
    where: { businessId_externalId: { businessId, externalId: "DEMO-BANK-001" } },
    update: {},
    create: {
      businessId,
      externalId: "DEMO-BANK-001",
      source: "SANDBOX",
      transactionDate: new Date(),
      description: "Demo transfer · reference missing",
      amount: 6800,
      currency: "NGN",
    },
  });
  await db.expense.upsert({
    where: { id: "demo-expense-001" },
    update: {},
    create: {
      id: "demo-expense-001",
      businessId,
      description: "Daily generator fuel",
      category: "Utilities",
      amount: 3500,
      recordedBy: user.id,
    },
  });
  console.log("Demo workspace ready: owner@naijastock.demo");
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => db.$disconnect());
