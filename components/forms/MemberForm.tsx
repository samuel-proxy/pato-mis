"use client";

import { useState } from "react";
import type { MemberRegistrationInput } from "@/types/member";

const inp =
  "w-full border border-slate-400 rounded px-3 py-2 text-sm bg-white text-black outline-none focus:border-blue-900";

interface MemberFormProps {
  /** Returns the database-generated membership number. */
  onSubmit: (input: MemberRegistrationInput) => Promise<string>;
}

/** Register a member and send a passwordless account invitation. */
export default function MemberForm({ onSubmit }: MemberFormProps) {
  const [name, setName] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [idVerified, setIdVerified] = useState(true);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    setError("");
    setResult("");
    try {
      const membershipNo = await onSubmit({ name, nationalId, phone, email, idVerified });
      setResult(
        `Member ${membershipNo} — ${name.trim()} — ID ${idVerified ? "verified" : "not verified"}. An invitation was sent to ${email.trim()}.`
      );
      setName("");
      setNationalId("");
      setPhone("");
      setEmail("");
      setIdVerified(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to register member.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-sm">
          <span className="text-slate-600">Full name</span>
          <input className={`${inp} mt-1`} value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="block text-sm">
          <span className="text-slate-600">National ID (7–8 digits)</span>
          <input
            className={`${inp} mt-1`}
            value={nationalId}
            onChange={(e) => setNationalId(e.target.value)}
            inputMode="numeric"
            pattern="[0-9]{7,8}"
            required
          />
        </label>
        <label className="block text-sm">
          <span className="text-slate-600">Phone</span>
          <input
            className={`${inp} mt-1`}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0712345678 or +254712345678"
            type="tel"
            required
          />
        </label>
        <label className="block text-sm">
          <span className="text-slate-600">Email (required for the invitation)</span>
          <input className={`${inp} mt-1`} value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
        </label>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={idVerified}
          onChange={(e) => setIdVerified(e.target.checked)}
        />
        ID verified (FR16)
      </label>

      <p className="text-xs text-slate-500">
        The database generates the membership number. An invitation is emailed to the member, who
        creates their own password. Staff never set or share a member password.
      </p>

      <button
        type="button"
        disabled={saving}
        className="rounded bg-blue-900 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
        onClick={() => void submit()}
      >
        {saving ? "Saving..." : "Register member"}
      </button>

      {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-800">{error}</p>}
      {result && (
        <p className="rounded border border-green-200 bg-green-50 p-2 text-sm text-green-900">{result}</p>
      )}
    </div>
  );
}
