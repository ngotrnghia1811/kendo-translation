"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

// Sign-in form. Round 54 answer 10 (Q-A 2026-10-28 l129): the form posts to the login route, and the route sets an httpOnly cookie.
// The browser code never reads the token. The password stays in this form until the post.
// Unit RC1 (round 63): the same form serves the reader pages (variant "reader"). With no `next`, a reader goes to /read and the other roles go to /translate.
export default function HtvSignIn({ next, variant = "htv" }: { next: string | null; variant?: "htv" | "reader" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Unit VW168 (Q-A 5:1.8): the password is hidden at first, and the Remember me box is ticked at first.
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/htv/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, remember }) });
      const j = (await r.json()) as { error?: string; user?: { role?: string } };
      if (!r.ok) {
        setError(j.error ?? "Sign-in failed.");
        setPassword("");
        setShowPassword(false);
        return;
      }
      router.push(next ?? (j.user?.role === "reader" ? "/read" : "/translate"));
      router.refresh();
    } catch {
      setError("The app did not answer. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto mt-10 max-w-sm space-y-3 rounded border border-line bg-white/70 p-5">
      <h1 className="text-lg font-semibold">{variant === "reader" ? "Sign in to read" : "Sign in to Translator Mode"}</h1>
      <label className="block text-sm">
        Email
        <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded border border-line bg-white p-2" />
      </label>
      <label className="block text-sm">
        Password
        <span className="mt-1 flex w-full rounded border border-line bg-white">
          <input type={showPassword ? "text" : "password"} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="min-w-0 flex-1 rounded-l bg-transparent p-2" />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-pressed={showPassword}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="rounded-r border-l border-line px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="mt-1" />
        <span>
          Remember me
          <span className="block text-xs text-muted">Stay signed in on this device.</span>
        </span>
      </label>
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} className="w-full rounded bg-accent px-3 py-2 font-semibold text-white disabled:opacity-50">
        {busy ? "Signing in…" : "Sign in"}
      </button>
      {variant === "reader" ? (
        <p className="text-sm">
          No account yet? <Link href="/sign-up" className="text-accent underline">Create an account</Link>
        </p>
      ) : null}
    </form>
  );
}
