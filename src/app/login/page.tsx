"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Boxes, Store } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form.entries());
    try {
      const response = await fetch(`/api/auth/${register ? "register" : "login"}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to sign in");
      router.replace("/");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to sign in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-bg">
      <section className="auth-card">
        <div className="brand" style={{ padding: 0, marginBottom: 28 }}>
          <span className="brand-mark"><Boxes size={19} /></span> NaijaStock
        </div>
        <p className="eyebrow">{register ? "Start your workspace" : "Welcome back"}</p>
        <h1 className="page-title" style={{ fontSize: 24, marginTop: 8 }}>
          {register ? "Set up your business" : "Sign in to your account"}
        </h1>
        <p className="page-subtitle" style={{ marginBottom: 25 }}>
          {register ? "Manage stock, sales and verified payments in one place." : "Your stock and money records, all in one place."}
        </p>
        <form onSubmit={submit} className="grid gap-4">
          {register && (
            <>
              <label>
                <span className="form-label">Your name</span>
                <input className="input" name="name" autoComplete="name" required minLength={2} maxLength={80} />
              </label>
              <label>
                <span className="form-label">Business name</span>
                <input className="input" name="businessName" autoComplete="organization" required minLength={2} maxLength={100} />
              </label>
              <label>
                <span className="form-label">Business phone (optional)</span>
                <input className="input" name="phone" type="tel" placeholder="+234 800 000 0000" maxLength={20} />
              </label>
            </>
          )}
          <label>
            <span className="form-label">Email address</span>
            <input className="input" name="email" type="email" autoComplete="email" required maxLength={254} />
          </label>
          <label>
            <span className="form-label">Password</span>
            <input className="input" name="password" type="password" autoComplete={register ? "new-password" : "current-password"} required minLength={register ? 10 : 1} maxLength={128} />
            {register && <span className="text-[11px] text-slate-500">Use at least 10 characters.</span>}
          </label>
          {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
          <button className="btn btn-primary w-full" disabled={busy} type="submit">
            {busy ? "Please wait…" : register ? <><Store size={15} /> Create business account</> : "Sign in"}
          </button>
        </form>
        <p className="mt-5 text-center text-xs text-slate-500">
          {register ? "Already registered?" : "New to NaijaStock?"}{" "}
          <button className="font-bold text-emerald-700 hover:underline" onClick={() => { setRegister(!register); setError(""); }}>
            {register ? "Sign in" : "Create an account"}
          </button>
        </p>
        <p className="mt-6 border-t border-slate-100 pt-4 text-center text-[10px] leading-5 text-slate-400">
          Your business data is private. Bank transactions are only marked confirmed when supported by statement evidence.
        </p>
      </section>
    </main>
  );
}
