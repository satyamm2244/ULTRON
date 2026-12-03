import { NextResponse, connection } from "next/server";
import { isGoogleOAuthConfigured } from "@/lib/google-auth";

export async function GET() {
  await connection();
  return NextResponse.json({
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    elevenLabsConfigured: Boolean(process.env.ELEVENLABS_API_KEY?.trim()),
    elevenLabsVoiceConfigured: Boolean(process.env.ELEVENLABS_VOICE_ID?.trim()),
    googleOAuthConfigured: isGoogleOAuthConfigured(),
  });
}
