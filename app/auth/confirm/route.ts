import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const confirmationUrl = new URL("/auth/accept-invitation", requestUrl);
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type");

  if (tokenHash) confirmationUrl.searchParams.set("token_hash", tokenHash);
  if (type) confirmationUrl.searchParams.set("type", type);

  return NextResponse.redirect(confirmationUrl);
}
