"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import Card from "@/components/ui/Card";
import { createClient } from "@/lib/supabase/client";

type ConfirmationPageProps = {
  searchParams: Promise<{
    token_hash?: string | string[];
    type?: string | string[];
  }>;
};

export default function AcceptInvitationPage({ searchParams }: ConfirmationPageProps) {
  const params = use(searchParams);
  const router = useRouter();
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const tokenHash = typeof params.token_hash === "string" ? params.token_hash : "";
  const type = params.type === "invite" || params.type === "recovery" ? params.type : null;
  const invalidLink = !tokenHash || !type;
  const invalidLinkMessage =
    "This email link did not include its verification details. Check the Supabase email template uses RedirectTo with token_hash={{ .TokenHash }} and type=invite (or recovery for password resets), then send a new email.";

  async function verifyInvitation() {
    if (!tokenHash || !type) {
      setError("This invitation link is incomplete or invalid. Ask your administrator for a new one.");
      return;
    }

    setError("");
    setVerifying(true);
    try {
      const { error: verifyError } = await createClient().auth.verifyOtp({
        token_hash: tokenHash,
        type,
      });
      if (verifyError) {
        setError(
          type === "recovery"
            ? `This password reset link could not be verified: ${verifyError.message}. In Supabase Authentication > Email Templates > Reset password, use the app's RedirectTo with token_hash={{ .TokenHash }} and type=recovery, then request a new reset link.`
            : `This invitation link could not be verified: ${verifyError.message}`
        );
        return;
      }

      router.replace("/set-password");
      router.refresh();
    } catch (verificationError) {
      setError(
        verificationError instanceof Error
          ? verificationError.message
          : "Unable to verify this invitation."
      );
    } finally {
      setVerifying(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center px-4 py-10">
      <Card className="w-full">
        <h1 className="text-2xl font-bold text-slate-900">
          {type === "recovery" ? "Confirm your password reset" : "Confirm your invitation"}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {type === "recovery"
            ? "Continue to verify this link and choose a new password."
            : "Continue to verify this link and choose your password."}
        </p>

        {(error || invalidLink) && (
          <p role="alert" className="mt-4 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error || invalidLinkMessage}
          </p>
        )}

        <button
          type="button"
          onClick={() => void verifyInvitation()}
          disabled={verifying || invalidLink}
          className="mt-5 rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
        >
          {verifying ? "Verifying..." : "Continue"}
        </button>
      </Card>
    </main>
  );
}
