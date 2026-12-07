import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseCsv } from "@/lib/csv";
import { matchByReference } from "@/lib/reconciliation";
import { assertSameOrigin, errorResponse } from "@/lib/http";

function columnIndex(headers: string[], ...names: string[]) {
  return headers.findIndex((header) => names.includes(header.trim().toLowerCase().replace(/[\s_-]+/g, "")));
}

function parseAmount(value: string) {
  const cleaned = value.replace(/[₦,\s]/g, "").trim();
  if (!cleaned) return 0;
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || Math.abs(amount) > 1_000_000_000) {
    throw new Response("Statement amount is invalid or exceeds the supported limit", { status: 400 });
  }
  return amount;
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const session = await requireSession(["OWNER", "MANAGER", "ACCOUNTANT"]);
    const form = await request.formData();
    const file = form.get("statement");
    if (!(file instanceof File) || file.size === 0 || file.size > 2_000_000) {
      return NextResponse.json({ error: "Choose a CSV statement no larger than 2 MB" }, { status: 400 });
    }

    let rows: string[][];
    try {
      rows = parseCsv(await file.text());
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid CSV file" }, { status: 400 });
    }
    if (rows.length < 2 || rows.length > 5001) {
      return NextResponse.json({ error: "Statement must contain a header and up to 5,000 transactions" }, { status: 400 });
    }
    const headers = rows[0];
    const dateColumn = columnIndex(headers, "date", "transactiondate", "valuedate");
    const descriptionColumn = columnIndex(headers, "description", "narration", "details");
    const referenceColumn = columnIndex(headers, "reference", "transactionreference", "ref");
    const idColumn = columnIndex(headers, "transactionid", "externalid", "id");
    const amountColumn = columnIndex(headers, "amount", "transactionamount");
    const creditColumn = columnIndex(headers, "credit", "deposit");
    const debitColumn = columnIndex(headers, "debit", "withdrawal");
    if (dateColumn < 0 || descriptionColumn < 0 || (amountColumn < 0 && creditColumn < 0 && debitColumn < 0)) {
      return NextResponse.json({
        error: "CSV needs date, description, and amount columns (or credit/debit columns)",
      }, { status: 400 });
    }

    const data = rows.slice(1).map((row, index) => {
      const date = new Date(row[dateColumn] ?? "");
      const description = row[descriptionColumn]?.trim();
      const amount = amountColumn >= 0
        ? parseAmount(row[amountColumn] ?? "")
        : parseAmount(row[creditColumn] ?? "") - parseAmount(row[debitColumn] ?? "");
      if (
        !Number.isFinite(date.getTime()) ||
        date.getTime() > Date.now() + 24 * 60 * 60 * 1000 ||
        !Number.isFinite(amount) ||
        Math.abs(amount) > 1_000_000_000 ||
        !description ||
        description.length > 500
      ) {
        throw new Response(`Invalid transaction on CSV row ${index + 2}`, { status: 400 });
      }
      const reference = referenceColumn >= 0 ? row[referenceColumn]?.trim() || null : null;
      if (reference && reference.length > 120) {
        throw new Response(`Reference is too long on CSV row ${index + 2}`, { status: 400 });
      }
      const externalId = idColumn >= 0 && row[idColumn]?.trim()
        ? row[idColumn].trim()
        : createHash("sha256")
          .update(`${date.toISOString()}|${description}|${amount}|${reference ?? ""}|${index}`)
          .digest("hex");
      if (externalId.length > 150) {
        throw new Response(`Transaction ID is too long on CSV row ${index + 2}`, { status: 400 });
      }
      return {
        businessId: session.business.id,
        externalId,
        source: "CSV_STATEMENT" as const,
        transactionDate: date,
        description,
        reference,
        amount,
      };
    });

    const created = await db.$transaction(async (tx) => {
      const transactions = await tx.bankTransaction.createManyAndReturn({
        data,
        skipDuplicates: true,
      });
      await tx.auditLog.create({
        data: {
          businessId: session.business.id,
          actorId: session.user.id,
          action: "BANK_STATEMENT_IMPORTED",
          entityType: "BankStatement",
          details: {
            fileName: file.name.slice(0, 255),
            imported: transactions.length,
            duplicates: data.length - transactions.length,
          },
        },
      });
      return transactions;
    });

    const imported = created.length;
    const duplicates = data.length - imported;
    let matched = 0;
    for (const transaction of created) {
      if (await matchByReference(session.business.id, transaction.id, session.user.id)) matched += 1;
    }
    return NextResponse.json({ imported, duplicates, matched });
  } catch (error) {
    return errorResponse(error);
  }
}
