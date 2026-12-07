"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, ArrowDownToLine, ArrowLeftRight, BarChart3, Boxes, Check, ChevronDown,
  CircleDollarSign, ClipboardList, CreditCard, FileUp, LayoutDashboard, LogOut, Package,
  Plus, Receipt, Search, ShoppingBag, TrendingUp, Wallet, X,
} from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

type Product = {
  id: string; name: string; sku: string; category: string; barcode?: string | null; costPrice?: number | string | null;
  sellingPrice: number | string; stock: number; lowStockAt: number;
};
type StockMovement = { id: string; quantity: number; reason: string; reference?: string | null; createdAt: string };
type Sale = {
  id: string; reference: string; total: number | string; paymentMethod: string;
  status: string; customerName?: string | null; createdAt: string;
  items: { quantity: number; unitPrice: number | string; product: { name: string } }[];
  matches: { amount: number | string }[];
};
type BankTransaction = {
  id: string; transactionDate: string; description: string; reference?: string | null;
  amount: number | string; source: string; match?: { id: string } | null;
};
type Expense = { id: string; description: string; category: string; amount: number | string; createdAt: string };
type Dashboard = {
  business: { name: string };
  summary: { todaySales: number; todayExpenses: number | null; bankConfirmedToday: number | null; stockValue: number | null; estimatedProfit: number | null; pendingSales: number; unmatchedDeposits: number };
  products: Product[];
  lowStock: Product[];
  chart: { date: string; label: string; sales: number; bankConfirmed: number; discrepancy: number; expenses: number }[];
};
type Page = "Overview" | "Inventory" | "Point of sale" | "Reconciliation" | "Expenses";

const navigation: { name: Page; icon: typeof LayoutDashboard }[] = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Inventory", icon: Package },
  { name: "Point of sale", icon: ShoppingBag },
  { name: "Reconciliation", icon: ArrowLeftRight },
  { name: "Expenses", icon: Wallet },
];

const money = (amount: number | string | null | undefined) =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(Number(amount) || 0);
const dateTime = (date: string) => new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(date));

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? "Request failed");
  return result as T;
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    CONFIRMED: "badge-green", PARTIALLY_PAID: "badge-yellow", PENDING: "badge-gray",
    DISPUTED: "badge-red", REFUNDED: "badge-red",
  };
  const labels: Record<string, string> = {
    CONFIRMED: "Bank confirmed", PARTIALLY_PAID: "Partially paid", PENDING: "Pending verification",
    DISPUTED: "Disputed", REFUNDED: "Refunded",
  };
  return <span className={`badge ${styles[status] ?? "badge-gray"}`}>{labels[status] ?? status}</span>;
}

export default function Home() {
  const router = useRouter();
  const [page, setPage] = useState<Page>("Overview");
  const [user, setUser] = useState<{ name: string; email: string } | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");
  const [modal, setModal] = useState<"product" | "expense" | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [movementProduct, setMovementProduct] = useState<{ product: Product; movements: StockMovement[] } | null>(null);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [paymentMethod, setPaymentMethod] = useState("BANK_TRANSFER");
  const [customerName, setCustomerName] = useState("");
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [selectedSales, setSelectedSales] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState("");

  const refresh = useCallback(async (currentRole: string) => {
    const [dashboardData, salesData] = await Promise.all([
      api<Dashboard>("/api/dashboard"),
      api<{ sales: Sale[] }>("/api/sales"),
    ]);
    let transactionList: BankTransaction[] = [];
    let expenseList: Expense[] = [];
    if (currentRole !== "CASHIER") {
      const [reconciliation, expensesData] = await Promise.all([
        api<{ transactions: BankTransaction[] }>("/api/reconciliation"),
        api<{ expenses: Expense[] }>("/api/expenses"),
      ]);
      transactionList = reconciliation.transactions;
      expenseList = expensesData.expenses;
    }
    setDashboard(dashboardData);
    setSales(salesData.sales);
    setTransactions(transactionList);
    setExpenses(expenseList);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const auth = await api<{ user: { name: string; email: string }; business: { name: string }; role: string }>("/api/auth/me");
        setUser(auth.user);
        setRole(auth.role);
        await refresh(auth.role);
      } catch {
        router.replace("/login");
      } finally {
        setLoading(false);
      }
    })();
  }, [refresh, router]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const canManage = role === "OWNER" || role === "MANAGER";
  const visibleNavigation = role === "CASHIER"
    ? navigation.filter((item) => item.name !== "Reconciliation" && item.name !== "Expenses")
    : role === "ACCOUNTANT"
      ? navigation.filter((item) => item.name !== "Point of sale")
    : navigation;
  const filteredProducts = useMemo(() =>
    (dashboard?.products ?? []).filter((product) =>
      `${product.name} ${product.sku} ${product.category}`.toLowerCase().includes(search.toLowerCase()),
    ), [dashboard?.products, search]);
  const cartTotal = useMemo(() => Object.entries(cart).reduce((sum, [id, quantity]) => {
    const product = dashboard?.products.find((item) => item.id === id);
    return sum + (product ? Number(product.sellingPrice) * quantity : 0);
  }, 0), [cart, dashboard?.products]);

  async function signOut() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    setBusy(true);
    try {
      if (editingProduct) {
        await api("/api/products", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: editingProduct.id, product: values }) });
      } else {
        await api("/api/products", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
      }
      setModal(null);
      setEditingProduct(null);
      await refresh(role);
      setToast(editingProduct ? "Product updated and stock history recorded." : "Product added to your inventory.");
    } catch (reason) {
      setToast(reason instanceof Error ? reason.message : "Could not save product");
    } finally {
      setBusy(false);
    }
  }

  async function archiveProduct(product: Product) {
    if (!window.confirm(`Archive ${product.name}? It will be hidden from the inventory and POS.`)) return;
    try {
      await api(`/api/products/${product.id}`, { method: "DELETE" });
      await refresh(role);
      setToast("Product archived.");
    } catch (reason) {
      setToast(reason instanceof Error ? reason.message : "Could not archive product");
    }
  }

  async function showStockHistory(product: Product) {
    try {
      const result = await api<{ product: Product & { movements: StockMovement[] } }>(`/api/products/${product.id}`);
      setMovementProduct({ product: result.product, movements: result.product.movements });
    } catch (reason) {
      setToast(reason instanceof Error ? reason.message : "Could not load stock history");
    }
  }

  async function recordSale() {
    const items = Object.entries(cart).map(([productId, quantity]) => ({ productId, quantity }));
    if (!items.length) return;
    setBusy(true);
    try {
      const result = await api<{ sale: Sale }>("/api/sales", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items, paymentMethod, customerName }),
      });
      setReceiptSale(result.sale);
      setCart({});
      setCustomerName("");
      await refresh(role);
    } catch (reason) {
      setToast(reason instanceof Error ? reason.message : "Could not record sale");
    } finally {
      setBusy(false);
    }
  }

  async function submitExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    setBusy(true);
    try {
      await api("/api/expenses", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
      setModal(null);
      await refresh(role);
      setToast("Expense recorded.");
    } catch (reason) {
      setToast(reason instanceof Error ? reason.message : "Could not record expense");
    } finally {
      setBusy(false);
    }
  }

  async function importStatement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    try {
      const result = await api<{ imported: number; duplicates: number; matched: number }>("/api/reconciliation/import", { method: "POST", body: form });
      await refresh(role);
      setToast(`${result.imported} transactions imported · ${result.matched} matched by reference · ${result.duplicates} duplicates skipped.`);
      formElement.reset();
    } catch (reason) {
      setToast(reason instanceof Error ? reason.message : "Could not import statement");
    } finally {
      setBusy(false);
    }
  }

  async function matchTransaction(transactionId: string) {
    const saleId = selectedSales[transactionId];
    if (!saleId) return;
    setBusy(true);
    try {
      await api("/api/reconciliation/match", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ saleId, transactionId }),
      });
      await refresh(role);
      setToast("Transaction matched and added to the audit trail.");
    } catch (reason) {
      setToast(reason instanceof Error ? reason.message : "Could not match transaction");
    } finally {
      setBusy(false);
    }
  }

  if (loading || !dashboard) {
    return <main className="grid min-h-screen place-items-center text-sm text-slate-500">Loading your business…</main>;
  }

  const lowStock = dashboard.lowStock;
  const pendingSales = sales.filter((sale) => sale.status === "PENDING" || sale.status === "PARTIALLY_PAID");
  const reconciliationRate = sales.length
    ? Math.round((sales.filter((sale) => sale.status === "CONFIRMED").length / sales.length) * 100)
    : 0;
  const unmatchedTransactions = transactions.filter((transaction) =>
    !transaction.match && transaction.source !== "SANDBOX" && Number(transaction.amount) > 0,
  );
  const heading: Record<Page, string> = {
    Overview: "Good morning", Inventory: "Inventory", "Point of sale": "Point of sale",
    Reconciliation: "Bank reconciliation", Expenses: "Expenses",
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Boxes size={19} /></span> NaijaStock</div>
        <div className="business-chip">
          <div className="nav-label mb-1">Business workspace</div>
          <div className="truncate text-sm font-bold">{dashboard.business.name}</div>
          <div className="mt-1 text-[10px] text-slate-500">{role.toLowerCase()}</div>
        </div>
        <div className="nav-label mb-2 px-3">Workspace</div>
        <nav>
          {visibleNavigation.map(({ name, icon: Icon }) => (
            <button key={name} onClick={() => setPage(name)} className={`nav-link ${page === name ? "active" : ""}`}>
              <Icon size={16} strokeWidth={1.8} /> {name}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="mx-2 mb-4 rounded-xl border border-emerald-100 bg-emerald-50 p-3">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900"><ShieldCheckIcon /> Your data stays yours</div>
            <p className="mb-0 mt-1 text-[10px] leading-4 text-emerald-800/70">Sales are not bank-confirmed until matched with statement evidence.</p>
          </div>
          <button className="nav-link" onClick={signOut}><LogOut size={16} /> Sign out</button>
          <div className="mt-3 border-t border-slate-100 px-3 pt-3 text-[10px] text-slate-400">{user?.email}</div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500"><span className="text-emerald-700">Workspace</span><span>/</span>{page}</div>
          <div className="flex items-center gap-3">
            <span className="hide-mobile text-xs text-slate-500">Africa/Lagos · NGN</span>
            <div className="grid h-8 w-8 place-items-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">{user?.name.slice(0, 1).toUpperCase()}</div>
          </div>
        </header>

        <main className="content">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="page-title">{page === "Overview" ? `${heading[page]}, ${user?.name.split(" ")[0]}` : heading[page]}</h1>
              <p className="page-subtitle">
                {page === "Overview" ? "Here’s what’s happening with your business today." :
                  page === "Inventory" ? "Keep your products and stock levels up to date." :
                    page === "Point of sale" ? "Build a sale and keep your stock moving." :
                      page === "Reconciliation" ? "Verify recorded sales against actual bank statement entries." :
                        "Track operating costs and keep your estimated profit in view."}
              </p>
            </div>
            {page === "Inventory" && canManage && <button className="btn btn-primary" onClick={() => { setEditingProduct(null); setModal("product"); }}><Plus size={15} /> Add product</button>}
            {page === "Expenses" && (role === "OWNER" || role === "MANAGER" || role === "ACCOUNTANT") && <button className="btn btn-primary" onClick={() => setModal("expense")}><Plus size={15} /> Add expense</button>}
          </div>

          {page === "Overview" && <section>
            <div className={`mb-5 grid grid-cols-2 gap-3 ${role === "CASHIER" ? "lg:grid-cols-2" : "lg:grid-cols-4"}`}>
              <StatCard label="Today's sales" value={money(dashboard.summary.todaySales)} icon={<TrendingUp size={17} />} detail="Recorded sales · NGN" />
              {role === "CASHIER" ? <StatCard label="Active products" value={String(dashboard.products.length)} icon={<Package size={17} />} detail="Available in the POS" /> : <>
                <StatCard label="Today's expenses" value={money(dashboard.summary.todayExpenses)} icon={<Wallet size={17} />} detail="Recorded outgoings" />
                <StatCard label="Stock at cost" value={money(dashboard.summary.stockValue)} icon={<Package size={17} />} detail="Estimated inventory value" />
                <StatCard label="Bank confirmed today" value={money(dashboard.summary.bankConfirmedToday)} icon={<CircleDollarSign size={17} />} detail="Matched to bank evidence" />
              </>}
            </div>
            <div className={`mb-5 grid gap-5 ${role === "CASHIER" ? "" : "xl:grid-cols-[1.65fr_1fr]"}`}>
              <section className="card p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div><h2 className="text-sm font-bold">{role === "CASHIER" ? "My sales" : "Sales & expenses"}</h2><p className="mt-1 text-[11px] text-slate-500">Last 7 days · recorded values</p></div>
                  <span className="rounded-full bg-slate-50 p-2 text-emerald-700"><BarChart3 size={16} /></span>
                </div>
                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dashboard.chart} margin={{ top: 8, right: 4, left: -20, bottom: 0 }}>
                      <CartesianGrid stroke="#edf1ee" vertical={false} />
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "#829087" }} />
                      <Tooltip formatter={(value) => money(Number(value ?? 0))} contentStyle={{ borderRadius: 9, border: "1px solid #e8ede9", fontSize: 11 }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="sales" name="Sales" fill="#20875c" radius={[4, 4, 0, 0]} maxBarSize={24} />
                      {role !== "CASHIER" && <Bar dataKey="expenses" name="Expenses" fill="#b9d8c8" radius={[4, 4, 0, 0]} maxBarSize={24} />}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                {role !== "CASHIER" && <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px]">
                  <span className="text-slate-500">Estimated profit today</span>
                  <strong className="text-emerald-800">{money(dashboard.summary.estimatedProfit)} <span className="font-normal text-slate-400">· estimate</span></strong>
                </div>}
              </section>
              {role !== "CASHIER" && <section className="card p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div><h2 className="text-sm font-bold">Reconciliation pulse</h2><p className="mt-1 text-[11px] text-slate-500">Verification needs your attention</p></div>
                  <button className="btn btn-sm" onClick={() => setPage("Reconciliation")}>Review <ChevronDown size={13} /></button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <MiniMetric label="Unpaid sales" value={dashboard.summary.pendingSales} icon={<CreditCard size={15} />} />
                  <MiniMetric label="Unmatched deposits" value={dashboard.summary.unmatchedDeposits} icon={<ArrowDownToLine size={15} />} />
                </div>
                <div className="mt-4 rounded-lg border border-amber-100 bg-amber-50 p-3">
                  <div className="flex gap-2 text-xs font-bold text-amber-900"><AlertTriangle size={15} /> Sales need proof</div>
                  <p className="mb-0 mt-1 text-[11px] leading-4 text-amber-900/70">
                    A recorded sale is never treated as a confirmed payment until a bank statement transaction is matched.
                  </p>
                </div>
              </section>}
            </div>
            <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
              <section className="card overflow-hidden">
                <SectionHeading title="Recent sales" action={role === "CASHIER" ? undefined : "View reconciliation"} onAction={() => setPage("Reconciliation")} />
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Reference</th><th>Date</th><th>Payment method</th><th>Amount</th><th>Status</th></tr></thead>
                    <tbody>{sales.slice(0, 5).map((sale) => <tr key={sale.id}>
                      <td className="font-semibold">{sale.reference}</td><td>{dateTime(sale.createdAt)}</td><td>{prettyMethod(sale.paymentMethod)}</td>
                      <td className="font-semibold">{money(sale.total)}</td><td><StatusBadge status={sale.status} /></td>
                    </tr>)}
                    {!sales.length && <EmptyRow colSpan={5} text="No sales yet. Your sales will appear here." />}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="card overflow-hidden">
                <SectionHeading title="Low-stock watch" action="Manage inventory" onAction={() => setPage("Inventory")} />
                <div className="divide-y divide-slate-100">
                  {lowStock.slice(0, 5).map((product) => <div key={product.id} className="flex items-center justify-between px-4 py-3">
                    <div className="min-w-0"><div className="truncate text-xs font-semibold">{product.name}</div><div className="mt-1 text-[10px] text-slate-500">{product.sku} · {product.category}</div></div>
                    <span className={`badge ${product.stock === 0 ? "badge-red" : "badge-yellow"}`}>{product.stock} left</span>
                  </div>)}
                  {!lowStock.length && <p className="p-5 text-xs text-slate-500">Everything is stocked above its alert level.</p>}
                </div>
              </section>
            </div>
          </section>}

          {page === "Inventory" && <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
              <div><h2 className="text-sm font-bold">Products <span className="ml-1 text-slate-400">({dashboard.products.length})</span></h2><p className="mt-1 text-[11px] text-slate-500">{role === "CASHIER" ? "Current quantities available for point of sale." : "Stock value uses purchase cost, not selling price."}</p></div>
              <div className="relative w-full sm:w-64"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="input pl-9" placeholder="Search products…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
            </div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Product</th><th>SKU / category</th>{role !== "CASHIER" && <><th>Cost price</th></>}<th>Selling price</th><th>In stock</th>{role !== "CASHIER" && <th>Value at cost</th>}<th>Actions</th></tr></thead>
              <tbody>{filteredProducts.map((product) => <tr key={product.id}>
                <td className="font-semibold">{product.name}</td><td>{product.sku} <span className="block mt-1 text-[10px] text-slate-400">{product.category}</span></td>
                {role !== "CASHIER" && <td>{money(product.costPrice ?? 0)}</td>}<td>{money(product.sellingPrice)}</td>
                <td><span className={`badge ${product.stock <= product.lowStockAt ? "badge-yellow" : "badge-green"}`}>{product.stock} units</span></td>
                {role !== "CASHIER" && <td>{money(Number(product.costPrice ?? 0) * product.stock)}</td>}
                <td><div className="flex gap-2"><button className="btn btn-sm" onClick={() => showStockHistory(product)}>Stock history</button>{canManage && <><button className="btn btn-sm" onClick={() => { setEditingProduct(product); setModal("product"); }}>Edit / adjust</button><button className="btn btn-sm text-red-600" onClick={() => archiveProduct(product)}>Archive</button></>}</div></td>
              </tr>)}
              {!filteredProducts.length && <EmptyRow colSpan={role === "CASHIER" ? 5 : 7} text="No products found. Add your first product to start tracking stock." />}
              </tbody>
            </table></div>
          </section>}

          {page === "Point of sale" && <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
            <section className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 p-4">
                <div><h2 className="text-sm font-bold">Choose products</h2><p className="mt-1 text-[11px] text-slate-500">Items with zero stock cannot be added.</p></div>
                <div className="relative w-48"><Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="input pl-8" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search…" /></div>
              </div>
              <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredProducts.map((product) => <button key={product.id} disabled={product.stock < 1} onClick={() => setCart((current) => ({ ...current, [product.id]: Math.min(product.stock, (current[product.id] ?? 0) + 1) }))} className="rounded-xl border border-slate-100 p-3 text-left transition hover:border-emerald-300 hover:bg-emerald-50/30 disabled:cursor-not-allowed disabled:opacity-45">
                  <div className="mb-4 grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><Package size={16} /></div>
                  <div className="truncate text-xs font-bold">{product.name}</div>
                  <div className="mt-1 flex justify-between text-[10px] text-slate-500"><span>{product.sku}</span><span>{product.stock} in stock</span></div>
                  <div className="mt-3 text-sm font-bold text-emerald-800">{money(product.sellingPrice)}</div>
                </button>)}
                {!filteredProducts.length && <p className="col-span-full py-8 text-center text-xs text-slate-500">No products available. Add products in Inventory first.</p>}
              </div>
            </section>
            <section className="card p-5">
              <div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-bold">Current sale</h2><p className="mt-1 text-[11px] text-slate-500">{Object.values(cart).reduce((sum, qty) => sum + qty, 0)} items</p></div><ShoppingBag size={17} className="text-emerald-700" /></div>
              <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto">
                {Object.entries(cart).map(([id, quantity]) => {
                  const product = dashboard.products.find((item) => item.id === id);
                  if (!product) return null;
                  return <div key={id} className="flex items-center justify-between py-3">
                    <div className="min-w-0"><div className="truncate text-xs font-semibold">{product.name}</div><div className="mt-1 text-[10px] text-slate-500">{money(product.sellingPrice)} each</div></div>
                    <div className="flex items-center gap-2"><button className="btn btn-sm" onClick={() => setCart((current) => { const next = { ...current, [id]: (current[id] ?? 1) - 1 }; if (next[id] <= 0) delete next[id]; return next; })}>−</button><span className="w-5 text-center text-xs">{quantity}</span><button className="btn btn-sm" onClick={() => setCart((current) => ({ ...current, [id]: Math.min(product.stock, (current[id] ?? 0) + 1) }))}>+</button></div>
                  </div>;
                })}
                {!Object.keys(cart).length && <p className="py-9 text-center text-xs text-slate-400">Your cart is empty</p>}
              </div>
              <div className="mt-3 border-t border-slate-100 pt-4">
                <label className="mb-3 block"><span className="form-label">Customer name (optional)</span><input className="input" value={customerName} maxLength={120} onChange={(event) => setCustomerName(event.target.value)} placeholder="Walk-in customer" /></label>
                <label className="mb-4 block"><span className="form-label">Payment method</span><select className="select" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="BANK_TRANSFER">Bank transfer</option><option value="CASH">Cash</option><option value="POS">POS terminal</option><option value="OTHER">Other</option></select></label>
                <div className="mb-4 flex justify-between text-sm font-bold"><span>Total</span><span>{money(cartTotal)}</span></div>
                <button className="btn btn-primary w-full" disabled={!Object.keys(cart).length || busy} onClick={recordSale}><Receipt size={15} /> {busy ? "Recording…" : "Record sale"}</button>
                <p className="mb-0 mt-2 text-center text-[10px] leading-4 text-slate-500">Recording a sale does not confirm payment. Match it to a bank statement in Reconciliation.</p>
              </div>
            </section>
          </div>}

          {movementProduct && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setMovementProduct(null); }}>
            <section className="modal">
              <div className="mb-4 flex items-start justify-between"><div><h2 className="text-lg font-bold">Stock movement history</h2><p className="mt-1 text-xs text-slate-500">{movementProduct.product.name} · current stock {movementProduct.product.stock}</p></div><button className="btn btn-sm" onClick={() => setMovementProduct(null)}><X size={15} /></button></div>
              <div className="max-h-[55vh] divide-y divide-slate-100 overflow-y-auto">
                {movementProduct.movements.map((movement) => <div key={movement.id} className="flex items-center justify-between gap-3 py-3">
                  <div><div className="text-xs font-semibold">{movement.reason}</div><div className="mt-1 text-[10px] text-slate-500">{dateTime(movement.createdAt)}{movement.reference ? ` · ${movement.reference}` : ""}</div></div>
                  <span className={`badge ${movement.quantity < 0 ? "badge-yellow" : "badge-green"}`}>{movement.quantity > 0 ? "+" : ""}{movement.quantity}</span>
                </div>)}
                {!movementProduct.movements.length && <p className="py-8 text-center text-xs text-slate-500">No stock movements recorded.</p>}
              </div>
            </section>
          </div>}

          {page === "Reconciliation" && <div className="grid gap-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <StatCard label="Recorded sales" value={money(sales.reduce((sum, sale) => sum + Number(sale.total), 0))} icon={<ClipboardList size={17} />} detail="Last 100 sales" />
              <StatCard label="Bank-confirmed" value={money(sales.filter((sale) => sale.status === "CONFIRMED").reduce((sum, sale) => sum + Number(sale.total), 0))} icon={<Check size={17} />} detail="Matched from statement data" />
              <StatCard label="Unmatched deposits" value={String(unmatchedTransactions.length)} icon={<ArrowDownToLine size={17} />} detail="Require review" />
              <StatCard label="Unpaid sales" value={String(pendingSales.length)} icon={<CreditCard size={17} />} detail="Pending or partially paid" />
              <StatCard label="Reconciliation rate" value={`${reconciliationRate}%`} icon={<TrendingUp size={17} />} detail="Sales fully matched" />
            </div>
            <section className="card p-5">
              <div className="mb-3"><h2 className="text-sm font-bold">Daily reconciliation discrepancy</h2><p className="mt-1 text-[11px] text-slate-500">Recorded sales less fully bank-confirmed sales by sale date · last 7 days.</p></div>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={dashboard.chart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#edf1ee" vertical={false} />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: "#829087" }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: "#829087" }} tickFormatter={(value) => money(Number(value))} width={90} />
                    <Tooltip formatter={(value, name) => [money(Number(value ?? 0)), name]} contentStyle={{ borderRadius: 9, border: "1px solid #e8ede9", fontSize: 11 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="sales" name="Recorded sales" stroke="#85948a" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="bankConfirmed" name="Bank confirmed" stroke="#20875c" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="discrepancy" name="Discrepancy" stroke="#d88a21" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
            <section className="card p-5">
              <div className="mb-4 flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700"><FileUp size={17} /></span>
                <div><h2 className="text-sm font-bold">Import a bank statement</h2><p className="mt-1 text-[11px] leading-5 text-slate-500">CSV only · up to 2 MB · headers: date, description, amount (or credit/debit), and optional reference / transactionId.</p></div>
              </div>
              <form onSubmit={importStatement} className="flex flex-wrap items-center gap-3">
                <input className="input max-w-md" type="file" name="statement" accept=".csv,text/csv" required />
                <button className="btn btn-primary" type="submit" disabled={busy}><FileUp size={14} /> Import statement</button>
              </form>
              <p className="mb-0 mt-3 text-[10px] text-slate-500">Exact unique payment references can be matched automatically. All other deposits stay unmatched for human review; amounts alone never trigger an automatic match.</p>
            </section>
            <section className="card overflow-hidden">
              <SectionHeading title="Unmatched bank deposits" subtitle="Select a sale only when you have reviewed the bank statement evidence." />
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Transaction</th><th>Reference</th><th>Date</th><th>Deposit</th><th>Link to sale</th></tr></thead>
                <tbody>{unmatchedTransactions.map((transaction) => {
                  const candidates = pendingSales.filter((sale) => Number(sale.total) - sale.matches.reduce((sum, match) => sum + Number(match.amount), 0) >= Number(transaction.amount));
                  return <tr key={transaction.id}>
                    <td className="max-w-56"><div className="truncate font-semibold">{transaction.description}</div><div className="mt-1 text-[10px] text-slate-400">{transaction.source === "CSV_STATEMENT" ? "Imported statement" : transaction.source === "SANDBOX" ? "Demo only · not bank evidence" : transaction.source}</div></td>
                    <td>{transaction.reference || "—"}</td><td>{dateTime(transaction.transactionDate)}</td><td className="font-bold text-emerald-800">{money(transaction.amount)}</td>
                    <td><div className="flex min-w-56 gap-2">
                      <select className="select py-2" value={selectedSales[transaction.id] ?? ""} onChange={(event) => setSelectedSales((current) => ({ ...current, [transaction.id]: event.target.value }))}>
                        <option value="">Choose a sale…</option>
                        {candidates.map((sale) => <option key={sale.id} value={sale.id}>{sale.reference} · {money(sale.total)}</option>)}
                      </select>
                      <button className="btn btn-sm" disabled={!selectedSales[transaction.id] || busy || transaction.source === "SANDBOX"} onClick={() => matchTransaction(transaction.id)}>Match</button>
                    </div></td>
                  </tr>;
                })}
                {!unmatchedTransactions.length && <EmptyRow colSpan={5} text="No unmatched bank deposits. Import a statement to reconcile transactions." />}
                </tbody>
              </table></div>
            </section>
            <section className="card overflow-hidden">
              <SectionHeading title="Recorded sales" subtitle="A sale is bank-confirmed only after a bank statement transaction is matched." />
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Payment reference</th><th>Date</th><th>Method</th><th>Amount</th><th>Matched</th><th>Status</th></tr></thead>
                <tbody>{sales.map((sale) => <tr key={sale.id}><td className="font-semibold">{sale.reference}</td><td>{dateTime(sale.createdAt)}</td><td>{prettyMethod(sale.paymentMethod)}</td><td className="font-semibold">{money(sale.total)}</td><td>{money(sale.matches.reduce((sum, match) => sum + Number(match.amount), 0))}</td><td><StatusBadge status={sale.status} /></td></tr>)}
                  {!sales.length && <EmptyRow colSpan={6} text="No recorded sales yet." />}
                </tbody>
              </table></div>
            </section>
            <section className="card overflow-hidden">
              <SectionHeading title="Statement transactions" subtitle="Imported rows are retained as evidence, including unmatched entries." />
              <div className="table-wrap"><table className="table">
                <thead><tr><th>Description</th><th>Reference</th><th>Date</th><th>Amount</th><th>Status</th></tr></thead>
                <tbody>{transactions.slice(0, 50).map((transaction) => <tr key={transaction.id}><td>{transaction.description}</td><td>{transaction.reference || "—"}</td><td>{dateTime(transaction.transactionDate)}</td><td>{money(transaction.amount)}</td><td>{transaction.match ? <span className="badge badge-green">Matched</span> : <span className="badge badge-gray">Unmatched</span>}</td></tr>)}
                  {!transactions.length && <EmptyRow colSpan={5} text="No statement transactions imported yet." />}
                </tbody>
              </table></div>
            </section>
          </div>}

          {page === "Expenses" && <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 p-4">
              <div><h2 className="text-sm font-bold">Business expenses</h2><p className="mt-1 text-[11px] text-slate-500">Estimates are separate from verified bank account balances.</p></div>
              <span className="badge badge-gray">{expenses.length} records</span>
            </div>
            <div className="table-wrap"><table className="table">
              <thead><tr><th>Description</th><th>Category</th><th>Date</th><th>Amount</th></tr></thead>
              <tbody>{expenses.map((expense) => <tr key={expense.id}><td className="font-semibold">{expense.description}</td><td><span className="badge badge-gray">{expense.category}</span></td><td>{dateTime(expense.createdAt)}</td><td className="font-bold">{money(expense.amount)}</td></tr>)}
                {!expenses.length && <EmptyRow colSpan={4} text="No expenses recorded. Add your first business expense." />}
              </tbody>
            </table></div>
          </section>}

          <div className="mt-6 flex items-center justify-between text-[10px] text-slate-400"><span>NaijaStock · Nigerian Naira (NGN) · Africa/Lagos</span><span>Financial estimates are not bank balances.</span></div>
        </main>
      </div>

      <nav className="mobile-nav">
        {visibleNavigation.map(({ name, icon: Icon }) => <button key={name} onClick={() => setPage(name)} className={`nav-link ${page === name ? "active" : ""}`}><Icon size={17} /><span>{name === "Point of sale" ? "POS" : name === "Reconciliation" ? "Reconcile" : name}</span></button>)}
      </nav>

      {modal === "product" && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setModal(null); setEditingProduct(null); } }}>
        <section className="modal">
          <div className="mb-5 flex items-start justify-between"><div><h2 className="text-lg font-bold">{editingProduct ? "Edit product" : "Add a product"}</h2><p className="mt-1 text-xs text-slate-500">Stock changes are recorded in the movement audit trail.</p></div><button className="btn btn-sm" onClick={() => { setModal(null); setEditingProduct(null); }}><X size={15} /></button></div>
          <form onSubmit={submitProduct} className="grid gap-3 sm:grid-cols-2">
            <FormInput label="Product name" name="name" required defaultValue={editingProduct?.name} />
            <FormInput label="SKU" name="sku" required defaultValue={editingProduct?.sku} />
            <FormInput label="Category" name="category" required defaultValue={editingProduct?.category} />
            <FormInput label="Barcode (optional)" name="barcode" defaultValue={editingProduct?.barcode ?? ""} />
            <FormInput label="Purchase price (₦)" name="costPrice" type="number" min="0" step="0.01" required defaultValue={editingProduct ? Number(editingProduct.costPrice) : undefined} />
            <FormInput label="Selling price (₦)" name="sellingPrice" type="number" min="0" step="0.01" required defaultValue={editingProduct ? Number(editingProduct.sellingPrice) : undefined} />
            <FormInput label="Current stock" name="stock" type="number" min="0" step="1" required defaultValue={editingProduct?.stock ?? 0} />
            <FormInput label="Low-stock alert at" name="lowStockAt" type="number" min="0" step="1" required defaultValue={editingProduct?.lowStockAt ?? 5} />
            <div className="mt-2 flex justify-end gap-2 sm:col-span-2"><button type="button" className="btn" onClick={() => setModal(null)}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : editingProduct ? "Save changes" : "Add product"}</button></div>
          </form>
        </section>
      </div>}

      {modal === "expense" && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
        <section className="modal">
          <div className="mb-5 flex items-start justify-between"><div><h2 className="text-lg font-bold">Record an expense</h2><p className="mt-1 text-xs text-slate-500">This is a business-record estimate, not a verified bank debit.</p></div><button className="btn btn-sm" onClick={() => setModal(null)}><X size={15} /></button></div>
          <form onSubmit={submitExpense} className="grid gap-4">
            <FormInput label="Description" name="description" placeholder="e.g. Shop rent" required />
            <label><span className="form-label">Category</span><select className="select" name="category" required><option value="">Choose category</option>{["Rent", "Utilities", "Transport", "Staff", "Supplies", "Marketing", "Repairs", "Other"].map((item) => <option key={item}>{item}</option>)}</select></label>
            <FormInput label="Amount (₦)" name="amount" type="number" min="0.01" step="0.01" required />
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setModal(null)}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save expense"}</button></div>
          </form>
        </section>
      </div>}

      {receiptSale && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setReceiptSale(null); }}>
        <section className="modal">
          <div className="mb-4 flex items-center justify-between"><div><h2 className="text-lg font-bold">Sale recorded</h2><p className="mt-1 text-xs text-slate-500">Reference: {receiptSale.reference}</p></div><button className="btn btn-sm" onClick={() => setReceiptSale(null)}><X size={15} /></button></div>
          <div className="rounded-xl border border-amber-100 bg-amber-50 p-3 text-xs leading-5 text-amber-900">Payment is pending verification. This receipt is not proof of bank payment.</div>
          <div className="my-4 divide-y divide-slate-100">{receiptSale.items.map((item, index) => <div key={index} className="flex justify-between py-2 text-xs"><span>{item.product.name} × {item.quantity}</span><span>{money(Number(item.unitPrice) * item.quantity)}</span></div>)}</div>
          <div className="flex justify-between border-t border-slate-200 pt-3 text-sm font-bold"><span>Total</span><span>{money(receiptSale.total)}</span></div>
          <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={() => setReceiptSale(null)}>Close</button><button className="btn btn-primary" onClick={() => window.print()}><Receipt size={14} /> Print / save PDF</button></div>
          <div className="receipt"><h1>{dashboard.business.name}</h1><p>SALES RECEIPT · NOT PROOF OF BANK PAYMENT</p><p>Reference: {receiptSale.reference}</p><p>{new Date(receiptSale.createdAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}</p><hr />{receiptSale.items.map((item, index) => <p key={index}>{item.product.name} × {item.quantity} <span style={{ float: "right" }}>{money(Number(item.unitPrice) * item.quantity)}</span></p>)}<hr /><h2>Total: {money(receiptSale.total)}</h2><p>Payment status: Pending verification</p></div>
        </section>
      </div>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function ShieldCheckIcon() { return <Check size={14} />; }

function StatCard({ label, value, icon, detail }: { label: string; value: string; icon: React.ReactNode; detail: string }) {
  return <div className="card stat-card"><div className="flex items-center justify-between"><span className="stat-label">{label}</span><span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-50 text-emerald-700">{icon}</span></div><div className="stat-value">{value}</div><div className="mt-1 text-[10px] text-slate-400">{detail}</div></div>;
}

function MiniMetric({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return <div className="rounded-lg border border-slate-100 p-3"><div className="flex items-center justify-between text-slate-500"><span className="text-[10px] font-semibold">{label}</span>{icon}</div><div className="mt-2 text-xl font-bold">{value}</div></div>;
}

function SectionHeading({ title, subtitle, action, onAction }: { title: string; subtitle?: string; action?: string; onAction?: () => void }) {
  return <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4"><div><h2 className="text-sm font-bold">{title}</h2>{subtitle && <p className="mt-1 text-[10px] text-slate-500">{subtitle}</p>}</div>{action && <button className="btn btn-sm whitespace-nowrap" onClick={onAction}>{action}</button>}</div>;
}

function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return <tr><td colSpan={colSpan} className="py-10 text-center text-xs text-slate-400">{text}</td></tr>;
}

function FormInput(props: { label: string; name: string; required?: boolean; defaultValue?: string | number; type?: string; min?: string; max?: string; step?: string; placeholder?: string }) {
  const { label, name, ...inputProps } = props;
  return <label><span className="form-label">{label}</span><input className="input" name={name} {...inputProps} /></label>;
}

function prettyMethod(method: string) {
  return ({ BANK_TRANSFER: "Bank transfer", CASH: "Cash", POS: "POS terminal", OTHER: "Other" } as Record<string, string>)[method] ?? method;
}
