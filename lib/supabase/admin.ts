import "server-only";

import { createClient } from "@supabase/supabase-js";

export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Server-side invitations are not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function getAuthConfirmRedirectTo(): string {
  const appUrl = process.env.APP_URL;
  if (!appUrl) {
    throw new Error("Server invitations are not configured: APP_URL is missing.");
  }

  let parsedAppUrl: URL;
  try {
    parsedAppUrl = new URL(appUrl);
  } catch {
    throw new Error("APP_URL must be a valid absolute URL.");
  }
  if (parsedAppUrl.protocol !== "https:" && parsedAppUrl.hostname !== "localhost") {
    throw new Error("APP_URL must use HTTPS outside local development.");
  }

  return new URL("/auth/confirm", parsedAppUrl).toString();
}
