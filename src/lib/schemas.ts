import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(10).max(128),
  businessName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(20).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

export const productSchema = z.object({
  name: z.string().trim().min(1).max(120),
  sku: z.string().trim().min(1).max(40),
  category: z.string().trim().min(1).max(80),
  barcode: z.string().trim().max(80).optional(),
  costPrice: z.coerce.number().finite().min(0).max(1_000_000_000),
  sellingPrice: z.coerce.number().finite().min(0).max(1_000_000_000),
  stock: z.coerce.number().int().min(0).max(1_000_000),
  lowStockAt: z.coerce.number().int().min(0).max(1_000_000).default(5),
});

export const saleSchema = z.object({
  customerName: z.string().trim().max(120).optional(),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "POS", "OTHER"]),
  items: z.array(z.object({
    productId: z.string().min(1),
    quantity: z.coerce.number().int().min(1).max(100_000),
  })).min(1).max(100),
});

export const expenseSchema = z.object({
  description: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(80),
  amount: z.coerce.number().finite().positive().max(1_000_000_000),
});
