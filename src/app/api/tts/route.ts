import { NextRequest, NextResponse } from "next/server";

const FREE_PREMADE_FALLBACK_VOICE_ID = "pNInz6obpgDQGcFmaJgB";

async function streamElevenLabsVoice(
  apiKey: string,
  voiceId: string,
  spokenText: string
) {
  const upstreamUrl = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
    voiceId
  )}/stream?optimize_streaming_latency=3`;

  return fetch(upstreamUrl, {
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
}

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

  const primaryVoiceId = defaultVoiceId || FREE_PREMADE_FALLBACK_VOICE_ID;

  // Clean out accidental markdown characters so TTS sounds natural
  const spokenText = text
    .replace(/[*_`#>-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);

  try {
    let upstream = await streamElevenLabsVoice(apiKey, primaryVoiceId, spokenText);
    let usedFallbackVoice = false;

    if (upstream.status === 402 && primaryVoiceId !== FREE_PREMADE_FALLBACK_VOICE_ID) {
      const firstErr = await upstream.text().catch(() => "");
      if (
        firstErr.includes("paid_plan_required") ||
        firstErr.includes("library voices")
      ) {
        upstream = await streamElevenLabsVoice(
          apiKey,
          FREE_PREMADE_FALLBACK_VOICE_ID,
          spokenText
        );
        usedFallbackVoice = true;
      } else {
        return NextResponse.json(
          {
            error: `ElevenLabs TTS failed (402): ${firstErr.slice(0, 200)}`,
            fallbackSuggested: true,
          },
          { status: 402 }
        );
      }
    }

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
        ...(usedFallbackVoice
          ? { "X-Ultron-Voice-Fallback": FREE_PREMADE_FALLBACK_VOICE_ID }
          : {}),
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
