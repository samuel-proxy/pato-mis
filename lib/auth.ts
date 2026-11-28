import { ROLE_HOME } from "@/lib/constants";
import type { Role } from "@/types/user";

export function roleHome(role: Role): string {
  return ROLE_HOME[role];
}
