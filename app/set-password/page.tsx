"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Card from "@/components/ui/Card";
import { roleHome } from "@/lib/auth";
import { createClient } from "@/lib/supabase/client";
import { resolveAppUser } from "@/services/authService";

const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

export default function SetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError("");
    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) {
        setError("The verification session could not be verified. Open the latest invitation or password reset email and try again.");
        return;
      }
      const email = user.email?.trim().toLowerCase();
      if (!email) {
        setError("This verification session has no email address. Ask your administrator to check the account.");
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError("We couldn't update your password. Request a new link or contact your administrator.");
        return;
      }

      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) {
        setError("Your password was updated, but we couldn't sign you in. Return to sign in or contact your administrator.");
        return;
      }
      if (!signInData.user) {
        setError("Your password was updated, but we couldn't open your account. Contact your administrator.");
        return;
      }

      const appUser = await resolveAppUser(supabase, signInData.user);
      if ("error" in appUser) {
        setError("Your password was updated, but we couldn't open your account. Contact your administrator.");
        return;
      }

      router.replace(roleHome(appUser.user.role));
      router.refresh();
    } catch {
      setError("We couldn't set your password. Request a new link or contact your administrator.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center px-4 py-10">
      <Card className="w-full">
        <h1 className="text-2xl font-bold text-slate-900">Choose your password</h1>
        <p className="mt-2 text-sm text-slate-600">
          Create a password known only to you. We&apos;ll verify it with a fresh sign-in before continuing.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}

        <div className="mt-5 space-y-3">
          <label className="block text-sm">
            <span className="text-slate-600">New password</span>
            <input
              className={`${inp} mt-1`}
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-600">Confirm password</span>
            <input
              className={`${inp} mt-1`}
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
            />
          </label>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving}
            className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {saving ? "Verifying..." : "Set password and continue"}
          </button>
        </div>
      </Card>
    </main>
  );
}
