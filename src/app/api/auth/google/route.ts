import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  GOOGLE_CALENDAR_WRITE_SCOPE,
  GOOGLE_READONLY_SCOPES,
  GOOGLE_YOUTUBE_WRITE_SCOPE,
  getGoogleRedirectUri,
  isGoogleOAuthConfigured,
} from "@/lib/google-auth";

export async function GET(request: NextRequest) {
  if (!isGoogleOAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "Google OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and AUTH_SECRET.",
      },
      { status: 503 }
    );
  }

  const mode = request.nextUrl.searchParams.get("mode") || "readonly";
  const rawReturnTo = request.nextUrl.searchParams.get("returnTo") || "/";
  const returnTo = rawReturnTo.startsWith("/") ? rawReturnTo : "/";

  const scopes = [...GOOGLE_READONLY_SCOPES];
  if (mode === "calendar_write") {
    scopes.push(GOOGLE_CALENDAR_WRITE_SCOPE);
  } else if (mode === "youtube_write") {
    scopes.push(GOOGLE_YOUTUBE_WRITE_SCOPE);
  }

  const nonce = crypto.randomUUID();
  const statePayload = Buffer.from(
    JSON.stringify({ nonce, returnTo }),
    "utf8"
  ).toString("base64url");

  const cookieStore = await cookies();
  cookieStore.set("ultron_oauth_state", nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  const redirectUri = getGoogleRedirectUri(request.nextUrl.origin);
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!.trim());
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", scopes.join(" "));
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("include_granted_scopes", "true");
  authUrl.searchParams.set("state", statePayload);
  // Prompt consent on initial connection to ensure refresh_token is issued
  if (mode === "readonly") {
    authUrl.searchParams.set("prompt", "consent");
  }

  return NextResponse.redirect(authUrl.toString());
}
