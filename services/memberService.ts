import type { DB } from "@/lib/store";
import { outstandingLoans } from "@/lib/store";
import type { Member } from "@/types/member";

/** Search members by name or membership number. */
export function searchMembers(db: DB, query: string): Member[] {
  const q = query.trim();
  if (!q) return db.members;
  return db.members.filter(
    (m) => m.name.toLowerCase().includes(q.toLowerCase()) || m.id.includes(q.toUpperCase())
  );
}

export function getMember(db: DB, memberId: string): Member | undefined {
  return db.members.find((m) => m.id === memberId);
}

export function outstandingForMember(db: DB, memberId: string): number {
  return outstandingLoans(db, memberId);
}
