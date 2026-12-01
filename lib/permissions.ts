import type { Role } from "@/types/user";

/** Actions in the system, restricted by role. */
export type Action =
  | "loans.apply"
  | "loans.decide"
  | "loans.disburse"
  | "loans.recordRepayment"
  | "withdrawals.process"
  | "members.viewAll"
  | "members.register"
  | "products.manage"
  | "policy.manage"
  | "users.create"
  | "users.manageRoles"
  | "users.deactivate"
  | "reports.view"
  | "audit.view"
  | "backup.manage"
  | "sms.send"
  | "ussd.view";

const ROLE_ACTIONS: Record<Role, Action[]> = {
  member: ["loans.apply", "ussd.view"],
  officer: [
    "loans.decide",
    "loans.disburse",
    "loans.recordRepayment",
    "withdrawals.process",
    "members.viewAll",
    "reports.view",
    "sms.send",
    "ussd.view",
  ],
  sacco_admin: ["members.viewAll", "members.register", "products.manage", "policy.manage", "reports.view"],
  sysadmin: [
    "users.create",
    "users.manageRoles",
    "users.deactivate",
    "reports.view",
    "audit.view",
    "backup.manage",
    "sms.send",
    "ussd.view",
    "products.manage",
  ],
};

export function can(role: Role, action: Action): boolean {
  return ROLE_ACTIONS[role].includes(action);
}

export interface RolePermission {
  role: Role;
  label: string;
  description: string;
  actions: string[];
}

export const ROLE_PERMISSIONS: RolePermission[] = [
  {
    role: "member",
    label: "Sacco Member",
    description: "Views only their own balances, loans and statements; applies for loans, repays, contributes and requests withdrawals.",
    actions: ["Apply for a loan", "Repay a loan", "Contribute savings", "Request a withdrawal", "View own statement", "Use USSD"],
  },
  {
    role: "officer",
    label: "Credit Officer",
    description: "Processes loans and withdrawals; cannot create user accounts or assign roles.",
    actions: ["Approve / reject loans", "Disburse loans", "Record repayments", "Process withdrawals", "View member records", "Send SMS reminders"],
  },
  {
    role: "sacco_admin",
    label: "Sacco Administrator",
    description: "Registers members and sets products and policy; cannot approve or reject loans.",
    actions: ["Register members", "Verify identity documents", "Set loan products", "Set contribution policy", "View reports"],
  },
  {
    role: "sysadmin",
    label: "System Administrator",
    description: "Manages users, roles, audit log, reports and backup schedule preferences.",
    actions: ["Invite user accounts", "Assign roles", "Deactivate accounts", "View audit log", "Manage backup schedule", "View reports", "Send SMS reminders"],
  },
];
