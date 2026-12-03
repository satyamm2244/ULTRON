import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  getGoogleRedirectUri,
  getGoogleSession,
  saveGoogleSessionCookie,
} from "@/lib/google-auth";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const stateParam = request.nextUrl.searchParams.get("state");
  const errorParam = request.nextUrl.searchParams.get("error");

  let returnTo = "/";
  let stateNonce = "";

  if (stateParam) {
    try {
      const parsed = JSON.parse(
        Buffer.from(stateParam, "base64url").toString("utf8")
      ) as { nonce?: string; returnTo?: string };
      if (parsed.nonce) stateNonce = parsed.nonce;
      if (parsed.returnTo && parsed.returnTo.startsWith("/")) {
        returnTo = parsed.returnTo;
      }
    } catch {
      // ignore invalid state format
    }
  }

  if (errorParam) {
    const failUrl = new URL(returnTo, request.nextUrl.origin);
    failUrl.searchParams.set("google_error", errorParam);
    return NextResponse.redirect(failUrl.toString());
  }

  const cookieStore = await cookies();
  const expectedNonce = cookieStore.get("ultron_oauth_state")?.value;
  cookieStore.delete("ultron_oauth_state");

  if (!code || !expectedNonce || expectedNonce !== stateNonce) {
    const failUrl = new URL(returnTo, request.nextUrl.origin);
    failUrl.searchParams.set("google_error", "invalid_oauth_state");
    return NextResponse.redirect(failUrl.toString());
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    const failUrl = new URL(returnTo, request.nextUrl.origin);
    failUrl.searchParams.set("google_error", "missing_google_credentials");
    return NextResponse.redirect(failUrl.toString());
  }

  const redirectUri = getGoogleRedirectUri(request.nextUrl.origin);

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    const failUrl = new URL(returnTo, request.nextUrl.origin);
    failUrl.searchParams.set("google_error", "token_exchange_failed");
    return NextResponse.redirect(failUrl.toString());
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  let email: string | undefined;
  let name: string | undefined;
  let picture: string | undefined;

  try {
    const profileRes = await fetch(
      "https://www.googleapis.com/oauth2/v3/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      }
    );
    if (profileRes.ok) {
      const profile = (await profileRes.json()) as {
        email?: string;
        name?: string;
        picture?: string;
      };
      email = profile.email;
      name = profile.name;
      picture = profile.picture;
    }
  } catch {
    // Profile fetch optional
  }

  const existing = await getGoogleSession();
  const mergedScopes = Array.from(
    new Set([
      ...(existing?.scopes || []),
      ...(tokenData.scope ? tokenData.scope.split(" ") : []),
    ])
  );

  await saveGoogleSessionCookie({
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || existing?.refreshToken,
    expiresAt: Date.now() + (tokenData.expires_in || 3600) * 1000,
    scopes: mergedScopes,
    email: email || existing?.email,
    name: name || existing?.name,
    picture: picture || existing?.picture,
  });

  const okUrl = new URL(returnTo, request.nextUrl.origin);
  okUrl.searchParams.set("google_connected", "1");
  return NextResponse.redirect(okUrl.toString());
}
