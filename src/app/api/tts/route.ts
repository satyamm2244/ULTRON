import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  const defaultVoiceId = process.env.ELEVENLABS_VOICE_ID?.trim();

  if (!apiKey) {
    return NextResponse.json(
      {
        error: "ELEVENLABS_API_KEY is not configured in .env.local or Vercel.",
        fallbackSuggested: true,
      },
      { status: 503 }
    );
  }

  let body: { text?: string };
  try {
    body = (await request.json()) as { text?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const text = body.text?.trim();
  if (!text) {
    return NextResponse.json({ error: "Text is required." }, { status: 400 });
  }

  const voiceId = defaultVoiceId || "JBFqnCBsd6RMkjVDRZzb";

  // Clean out accidental markdown characters so TTS sounds natural
  const spokenText = text
    .replace(/[*_`#>-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);

  const upstreamUrl = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
    voiceId
  )}/stream?optimize_streaming_latency=3`;

  try {
    const upstream = await fetch(upstreamUrl, {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text: spokenText,
        model_id: "eleven_flash_v2_5",
        voice_settings: {
          stability: 0.45,
          similarity_boost: 0.8,
          style: 0.35,
          use_speaker_boost: true,
        },
      }),
    });

    if (!upstream.ok || !upstream.body) {
      const errText = await upstream.text().catch(() => "");
      return NextResponse.json(
        {
          error: `ElevenLabs TTS failed (${upstream.status}): ${errText.slice(
            0,
            200
          )}`,
          fallbackSuggested: true,
        },
        { status: upstream.status || 502 }
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to stream ElevenLabs TTS.",
        fallbackSuggested: true,
      },
      { status: 500 }
    );
  }
}
