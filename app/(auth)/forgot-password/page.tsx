"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

const inp =
  "mt-1 w-full rounded border border-slate-400 bg-white px-3 py-2 text-sm text-black outline-none focus:border-blue-900";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);

  async function sendResetLink() {
    setError("");
    setSent(false);
    setSending(true);
    try {
      const supabase = createClient();
      const redirectTo = new URL("/auth/confirm", window.location.origin).toString();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo }
      );
      if (resetError) {
        setError("We couldn't send a reset link right now. Please try again later.");
        return;
      }
      setSent(true);
    } catch {
      setError("We couldn't send a reset link right now. Please try again later.");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded border border-slate-300 bg-white p-8">
        <h1 className="mb-2 text-xl font-bold text-slate-900">Reset your password</h1>
        <p className="mb-6 text-sm text-slate-600">
          Enter your account email. If it matches an account, we&apos;ll email a secure reset link.
        </p>

        {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
        {sent && (
          <p role="status" className="mb-4 rounded border border-green-200 bg-green-50 p-2 text-sm text-green-900">
            If an account exists for that email, a password reset link has been sent.
          </p>
        )}

        <label htmlFor="reset-email" className="block text-sm font-medium text-slate-700">
          Email
        </label>
        <input
          id="reset-email"
          className={inp}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <button
          type="button"
          onClick={() => void sendResetLink()}
          disabled={sending || !email.trim()}
          className="mt-4 w-full rounded bg-blue-900 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {sending ? "Sending..." : "Send reset link"}
        </button>
        <Link href="/login" className="mt-4 block text-center text-sm text-slate-600 hover:underline">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
