import { cookies } from "next/headers";
import { EncryptJWT, jwtDecrypt } from "jose";
import type { GoogleConnectionStatus } from "./types";

const COOKIE_NAME = "ultron_google_session";

export const GOOGLE_READONLY_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/calendar.readonly",
];

export const GOOGLE_CALENDAR_WRITE_SCOPE =
  "https://www.googleapis.com/auth/calendar.events";

export const GOOGLE_YOUTUBE_WRITE_SCOPE =
  "https://www.googleapis.com/auth/youtube.force-ssl";

export interface GoogleSessionData {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
  scopes: string[];
  email?: string;
  name?: string;
  picture?: string;
}

function getEncryptionKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error(
      "AUTH_SECRET is missing or too short (minimum 16 characters required)."
    );
  }
  // Derive exact 32-byte key for A256GCM using SHA-256 style deterministic bytes
  const encoder = new TextEncoder();
  const raw = encoder.encode(secret);
  const key = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    key[i] = raw[i % raw.length] ^ ((i * 31 + raw.length) & 0xff);
  }
  return key;
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim() &&
      process.env.AUTH_SECRET?.trim()
  );
}

export function getGoogleRedirectUri(requestOrigin: string): string {
  const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const base = configuredAppUrl ? configuredAppUrl.replace(/\/+$/, "") : requestOrigin;
  return `${base}/api/auth/google/callback`;
}

export async function saveGoogleSessionCookie(
  data: GoogleSessionData
): Promise<void> {
  const key = getEncryptionKey();
  const token = await new EncryptJWT({ session: data })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .encrypt(key);

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearGoogleSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export async function getGoogleSession(): Promise<GoogleSessionData | null> {
  if (!process.env.AUTH_SECRET?.trim()) return null;
  const cookieStore = await cookies();
  const raw = cookieStore.get(COOKIE_NAME)?.value;
  if (!raw) return null;

  try {
    const key = getEncryptionKey();
    const { payload } = await jwtDecrypt(raw, key);
    const session = payload.session as GoogleSessionData | undefined;
    if (!session || !session.accessToken) return null;
    return session;
  } catch {
    return null;
  }
}

export async function getValidGoogleAccessToken(
  persistRefresh = true
): Promise<GoogleSessionData | null> {
  const session = await getGoogleSession();
  if (!session) return null;

  // Refresh 60s before expiry
  if (Date.now() < session.expiresAt - 60_000) {
    return session;
  }

  if (!session.refreshToken) {
    return null;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: session.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    return null;
  }

  const refreshed = (await res.json()) as {
    access_token: string;
    expires_in: number;
    scope?: string;
  };

  const updated: GoogleSessionData = {
    ...session,
    accessToken: refreshed.access_token,
    expiresAt: Date.now() + (refreshed.expires_in || 3600) * 1000,
    scopes: refreshed.scope ? refreshed.scope.split(" ") : session.scopes,
  };

  if (persistRefresh) {
    try {
      await saveGoogleSessionCookie(updated);
    } catch {
      // Ignore cookie write errors inside contexts where response headers are immutable
    }
  }

  return updated;
}

export function buildGoogleConnectionStatus(
  session: GoogleSessionData | null
): GoogleConnectionStatus {
  const configured = isGoogleOAuthConfigured();
  if (!session) {
    return {
      configured,
      connected: false,
      scopes: [],
      hasCalendarRead: false,
      hasCalendarWrite: false,
      hasYouTubeRead: false,
      hasYouTubeWrite: false,
    };
  }

  const scopes = session.scopes || [];
  const hasCalendarWrite =
    scopes.includes(GOOGLE_CALENDAR_WRITE_SCOPE) ||
    scopes.includes("https://www.googleapis.com/auth/calendar");
  const hasCalendarRead =
    hasCalendarWrite ||
    scopes.includes("https://www.googleapis.com/auth/calendar.readonly");
  const hasYouTubeWrite = scopes.includes(GOOGLE_YOUTUBE_WRITE_SCOPE);
  const hasYouTubeRead =
    hasYouTubeWrite ||
    scopes.includes("https://www.googleapis.com/auth/youtube.readonly");

  return {
    configured,
    connected: true,
    email: session.email,
    name: session.name,
    picture: session.picture,
    scopes,
    hasCalendarRead,
    hasCalendarWrite,
    hasYouTubeRead,
    hasYouTubeWrite,
  };
}
