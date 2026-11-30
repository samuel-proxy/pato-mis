"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import LoginForm from "@/components/forms/LoginForm";
import { login } from "@/services/authService";
import { roleHome } from "@/lib/auth";

/** Sign in (FR01) using Supabase Auth and the active application profile. */
export default function LoginPage() {
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const router = useRouter();

  async function handleLogin(email: string, password: string) {
    setError("");
    setIsSubmitting(true);
    try {
      const result = await login(email, password);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      router.replace(roleHome(result.user.role));
      router.refresh();
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "An unexpected sign-in error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded border border-slate-300 bg-white p-8">
        <h1 className="mb-6 text-xl font-bold text-slate-900">PATO SACCO</h1>

        <h2 className="mb-2 text-lg font-bold text-slate-900">Sign In</h2>
        <p className="mb-6 text-sm text-slate-500">
          Sign in with your email and the password you created from your invitation.
        </p>

        <LoginForm onSubmit={handleLogin} error={error} isSubmitting={isSubmitting} />

        <Link href="/forgot-password" className="mt-3 block text-right text-sm text-blue-900 hover:underline">
          Forgot password?
        </Link>

        <p className="mt-4 text-xs text-slate-500">
          Login requires an active account profile. Contact your administrator if you cannot sign in.
        </p>

        <p className="mt-6 text-center text-sm text-slate-500">
          Need assistance? Contact your SACCO administrator.
        </p>

        <Link href="/" className="mt-4 block text-center text-sm text-slate-600 hover:underline">
          Back to Homepage
        </Link>
      </div>
    </main>
  );
}
