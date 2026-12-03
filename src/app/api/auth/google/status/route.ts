import { NextResponse } from "next/server";
import {
  buildGoogleConnectionStatus,
  clearGoogleSessionCookie,
  getValidGoogleAccessToken,
} from "@/lib/google-auth";

export async function GET() {
  const session = await getValidGoogleAccessToken(true);
  return NextResponse.json(buildGoogleConnectionStatus(session));
}

export async function DELETE() {
  await clearGoogleSessionCookie();
  return NextResponse.json({ disconnected: true });
}
