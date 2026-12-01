"use client";

import { useMemo } from "react";
import { usePato } from "@/hooks/usePato";
import * as memberService from "@/services/memberService";
import { registerMember } from "@/services/saccoAdminService";
import type { Member, MemberRegistrationInput } from "@/types/member";

export function useMembers() {
  const { db, user, refresh, setMsg } = usePato();
  const members = useMemo(() => db?.members ?? [], [db]);

  function search(query: string): Member[] {
    if (!db) return [];
    return memberService.searchMembers(db, query);
  }

  function getMember(memberId: string): Member | undefined {
    return db?.members.find((member) => member.id === memberId);
  }

  function outstanding(memberId: string): number {
    if (!db) return 0;
    return memberService.outstandingForMember(db, memberId);
  }

  async function register(input: MemberRegistrationInput): Promise<string | null> {
    if (!user || (user.role !== "sacco_admin" && user.role !== "sysadmin")) return null;
    try {
      const membershipNo = await registerMember(input);
      await refresh();
      return membershipNo;
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Unable to register member.");
      return null;
    }
  }

  return { members, search, getMember, outstanding, register };
}
