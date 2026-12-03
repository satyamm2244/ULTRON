import { NextRequest, NextResponse } from "next/server";
import { Type } from "@google/genai";
import { generateWithModelFallback, getGeminiClient } from "@/lib/gemini";
import {
  buildGoogleConnectionStatus,
  getValidGoogleAccessToken,
} from "@/lib/google-auth";
import {
  fetchYouTubeOverview,
  postYouTubeCommentReply,
} from "@/lib/google-apis";
import type { YouTubeIdeasPayload } from "@/lib/types";

export async function GET() {
  const session = await getValidGoogleAccessToken(true);
  const status = buildGoogleConnectionStatus(session);

  if (!session || !status.connected) {
    return NextResponse.json(
      { error: "Google account is not connected.", notConnected: true },
      { status: 401 }
    );
  }

  if (!status.hasYouTubeRead) {
    return NextResponse.json(
      { error: "YouTube read scope not granted.", needsUpgrade: "readonly" },
      { status: 403 }
    );
  }

  try {
    const overview = await fetchYouTubeOverview(session.accessToken);
    return NextResponse.json(overview);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to fetch YouTube channel data.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const session = await getValidGoogleAccessToken(true);
  const status = buildGoogleConnectionStatus(session);

  if (!session || !status.connected) {
    return NextResponse.json(
      { error: "Google account is not connected.", notConnected: true },
      { status: 401 }
    );
  }

  let body: {
    action?: "ideas" | "reply";
    parentCommentId?: string;
    replyText?: string;
    approved?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (body.action === "reply") {
    if (!body.approved) {
      return NextResponse.json(
        { error: "Explicit user approval is required before posting any reply." },
        { status: 400 }
      );
    }
    if (!status.hasYouTubeWrite) {
      return NextResponse.json(
        {
          error:
            "YouTube write permission is required to post an approved comment reply.",
          needsUpgrade: "youtube_write",
        },
        { status: 403 }
      );
    }
    if (!body.parentCommentId || !body.replyText?.trim()) {
      return NextResponse.json(
        { error: "parentCommentId and replyText are required." },
        { status: 400 }
      );
    }

    try {
      const posted = await postYouTubeCommentReply(
        session.accessToken,
        body.parentCommentId,
        body.replyText.trim()
      );
      return NextResponse.json({ posted });
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Failed to post YouTube comment reply.",
        },
        { status: 500 }
      );
    }
  }

  if (body.action === "ideas") {
    if (!status.hasYouTubeRead) {
      return NextResponse.json(
        { error: "YouTube read scope not granted.", needsUpgrade: "readonly" },
        { status: 403 }
      );
    }

    try {
      const overview = await fetchYouTubeOverview(session.accessToken);
      const ai = getGeminiClient();

      const prompt = `Analyze Boss's YouTube channel and recent performance to suggest 5 high-CTR video ideas & titles, plus draft warm/confident creator replies for the top viewer comments below.

Channel: ${overview.channel?.title || "Unknown"} (${
        overview.channel?.subscriberCount || 0
      } subscribers, ${overview.channel?.viewCount || 0} views)
Latest Videos:
${overview.videos
  .map(
    (v) =>
      `- "${v.title}" (${v.viewCount} views, ${v.likeCount} likes, ${v.commentCount} comments)`
  )
  .join("\n")}

Top Comments:
${overview.comments
  .slice(0, 6)
  .map(
    (c) =>
      `- [commentId=${c.commentId}][videoId=${c.videoId}][videoTitle="${c.videoTitle}"][author="${c.authorDisplayName}"]: "${c.textDisplay}"`
  )
  .join("\n")}`;

      const response = await generateWithModelFallback(ai, {
        contents: prompt,
        config: {
          systemInstruction:
            "You are ULTRON acting as Boss's YouTube strategist. Suggest bold, clickable titles and authentic, concise comment replies ready for Boss's approval.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              ideas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    hook: { type: Type.STRING },
                    angle: { type: Type.STRING },
                  },
                  required: ["title", "hook", "angle"],
                },
              },
              draftReplies: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    commentId: { type: Type.STRING },
                    videoId: { type: Type.STRING },
                    videoTitle: { type: Type.STRING },
                    authorDisplayName: { type: Type.STRING },
                    originalComment: { type: Type.STRING },
                    suggestedReply: { type: Type.STRING },
                  },
                  required: [
                    "commentId",
                    "videoId",
                    "videoTitle",
                    "authorDisplayName",
                    "originalComment",
                    "suggestedReply",
                  ],
                },
              },
            },
            required: ["ideas", "draftReplies"],
          },
        },
      });

      const parsed = JSON.parse(response.text || "{}") as YouTubeIdeasPayload;
      return NextResponse.json(parsed);
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Failed to generate YouTube ideas and draft replies.",
        },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
