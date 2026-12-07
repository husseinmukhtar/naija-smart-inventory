# ShopMarket

ShopMarket is an MVP for Nigerian SMEs to manage inventory, record POS sales and expenses, and reconcile those records against imported bank statements. It uses NGN and the `Africa/Lagos` timezone.

> **Payment integrity:** A recorded sale is pending verification by default. It becomes bank-confirmed only when a positive bank-statement transaction is matched to it. Automatic matching requires one unique exact payment reference; amount-only matches are never automatic.

## What works in this MVP

- Business registration, password login, owner/manager/cashier/accountant roles, scoped business data, and database-backed HTTP-only sessions.
- Product catalog, SKU, categories, cost/selling prices, low-stock alerts, stock adjustments and stock-movement records.
- POS cart, stock deduction, sale references and printable receipts. A receipt is not bank-payment evidence.
- Business expense records and dashboard sales, stock valuation, estimated profit and reconciliation summaries.
- CSV bank-statement import, duplicate protection, exact-reference auto-matching, partial payments and explicit human-reviewed matching.
- Append-only application audit events for product, sale, expense, import and match changes.
- Clearly labelled sandbox seed transactions. Seed data is not a real bank connection or a bank-confirmed payment.

The first release does **not** connect to a live bank, initiate payments, process refunds, upload expense receipts, or export PDF/CSV reports. No bank credentials, PINs or OTPs are requested or stored.

## Architecture

- **Web:** Next.js App Router, TypeScript, Tailwind CSS v4, Recharts and Lucide.
- **API:** Same-origin Next.js route handlers, Zod validation, role checks and business-scoped Prisma queries.
- **Database:** PostgreSQL via Prisma 7 and its `pg` driver adapter. Sales, stock deductions and their stock-movement/audit records are written transactionally.
- **Authentication:** bcrypt password hashes; random, database-backed sessions; only a SHA-256 hash of each session cookie is stored. The cookie is HTTP-only, SameSite=Lax and Secure in production. Login attempts are rate-limited in PostgreSQL.
- **Reconciliation:** Imported positive bank entries are evidence records. Exact, unique payment references may be auto-matched. Other transactions stay unmatched until a permitted user explicitly links them to a sale. Match and import actions are audited.
- **Provider boundary:** `src/lib/bank-providers/types.ts` describes the consent, token exchange, transaction-fetch and webhook-verification adapter expected for a future provider. There is intentionally no pretend live-provider implementation.

### Role access

- **Owner / Manager:** inventory maintenance, POS, expenses, dashboard and reconciliation.
- **Cashier:** POS, inventory/selling prices, stock levels and their own sales; purchase costs, expenses and bank reconciliation are withheld.
- **Accountant:** business financial summaries, expenses and reconciliation; no product maintenance or POS sale creation.

### Bank-provider research and rollout decision

The Nigerian Open Banking Nigeria site links the CBN open-banking framework and operational guidelines and describes customer authorization as a core principle. Its API specification describes API providers as potentially licensed financial institutions/service providers, as well as other eligible organizations. See [Open Banking Nigeria](https://openbanking.ng/), [its API specification](https://apis.openbanking.ng/) and the [CBN operational guidelines](https://www.cbn.gov.ng/Out/2023/CCD/Operational%20Guidelines%20for%20Open%20Banking%20in%20Nigeria.pdf).

Mono publicly advertises a customer-facing financial-data connection product ([Mono Connect](https://mono.co/)). It is a **provider candidate for technical due diligence**, not a verified selection: public product pages reviewed for this MVP do not establish its current CBN authorization, permitted use for this product, coverage, or production webhook contract. Therefore live bank access is not enabled. Before selecting or onboarding any provider, verify its current regulatory status and role with the CBN/provider, confirm customer-consent and data-retention terms, obtain the production API/webhook specification, and complete security and legal review. Do not treat ecosystem membership or marketing claims as proof of a license.

## Run locally

Requirements: Node.js 20.9+, npm and PostgreSQL 14+.

1. Install packages:

   ```sh
   npm install
   ```

2. Create a PostgreSQL database and copy `.env.example` to `.env`. Set `DATABASE_URL` and `APP_URL`. Keep `.env` out of source control.

3. Generate the Prisma client and create the schema:

   ```sh
   npm run db:generate
   npm run db:migrate -- --name init
   ```

4. (Optional) Seed a demo workspace. Set a local-only password of at least 10 characters; the password is not embedded in source:

   ```sh
   DEMO_PASSWORD='choose-a-local-demo-password' npm run db:seed
   ```

   Sign in as `owner@naijastock.demo` with the password you supplied. The seeded statement entry is marked `SANDBOX`, has no matching payment reference and is not confirmed.

5. Start the development server:

   ```sh
   npm run dev
   ```

   Open `http://localhost:3000`, register a business, or use the seeded demo account.

To run checks:

```sh
npm run typecheck
npm test
npm run lint
npm run build
```

The PostgreSQL database must be available for the application and Prisma-backed API routes. Unit tests cover CSV parsing, ambiguity-safe reference selection, and timestamped webhook-signature verification without requiring a live bank or database.

For production, deploy committed migrations with `npm run db:deploy`; do not run `prisma migrate dev` against a production database.

## CSV statement format

Upload a `.csv` file in Reconciliation, up to 2 MB / 5,000 transactions. Headers are case-insensitive:

```csv
date,description,amount,reference,transactionId
2026-12-01,Customer transfer,12000,NS-261201-ABC12345,bank-txn-001
```

`date`, `description` and `amount` are required; `amount` can be replaced by `credit` and/or `debit`. `reference` and a stable `transactionId` are recommended. If the statement has no transaction ID, the importer derives a repeatable ID using the transaction row. Imports are deduplicated per business. CSV rows are treated as user-supplied statement evidence, not as a direct bank connection; protect source statements and verify statement authenticity through your normal business controls.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string used by Prisma. |
| `APP_URL` | Deployment | Canonical public URL; use HTTPS in production. |
| `DEMO_PASSWORD` | Seed only | One-time demo seed password; do not use as a production credential. |

Never put provider secrets, database credentials, bank account credentials, PINs or OTPs in source code or browser-visible variables.

## Security and production checklist

- Use HTTPS, managed secrets, restricted PostgreSQL network access, encrypted backups and a least-privilege database account.
- Apply Prisma migrations as a controlled deployment step. Restrict database and log access; audit rows are append-only through the application, not tamper-proof against database administrators.
- Configure trusted proxy headers and infrastructure-level rate limiting in front of serverless instances. The included database login limiter is a baseline, not a substitute for edge/WAF controls.
- Review role assignments and ensure all application queries retain their `businessId` scope. Do not expose service-role database credentials to the browser.
- Add provider-specific customer-consent, token encryption/rotation, webhook signature and replay verification, revocation, retention and incident-response implementations before enabling bank connections.
- Reconciliation from CSV depends on authentic statements supplied by an authorized business user. Live-provider verification requires a provider connection and validated webhook/API contracts; neither is enabled by this MVP.

## Deployment

Deploy to a Node-compatible Next.js host such as Vercel, attach managed PostgreSQL, configure the environment variables, and run migrations before routing traffic. Set `APP_URL` to the HTTPS deployment URL. Do not enable provider flows until a provider is contractually approved and its adapter, consent experience, webhook validation and access-token encryption have been implemented and tested.
