import { NextRequest, NextResponse } from "next/server";
import { Type } from "@google/genai";
import {
  buildUltronSystemInstruction,
  generateWithModelFallback,
  getGeminiClient,
} from "@/lib/gemini";
import {
  buildGoogleConnectionStatus,
  getValidGoogleAccessToken,
} from "@/lib/google-auth";
import {
  createCalendarEvent,
  fetchTodayCalendarEvents,
  fetchYouTubeOverview,
} from "@/lib/google-apis";
import type {
  ChatActionPayload,
  MemoryCategory,
  MemoryItem,
  YouTubeIdeasPayload,
} from "@/lib/types";

interface ChatTurnInput {
  role: "user" | "assistant";
  content: string;
}

interface GeminiChatOutput {
  reply: string;
  newMemories?: Array<{
    category: MemoryCategory;
    fact: string;
    tags?: string[];
  }>;
  intent?:
    | "none"
    | "create_calendar_event"
    | "read_calendar"
    | "read_youtube"
    | "draft_youtube_ideas"
    | "morning_brief";
  calendarDraft?: {
    summary: string;
    startIso: string;
    endIso: string;
    description?: string;
  };
}

export async function POST(request: NextRequest) {
  let body: {
    message?: string;
    history?: ChatTurnInput[];
    memories?: MemoryItem[];
    timeZone?: string;
    currentTimeIso?: string;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const message = body.message?.trim();
  if (!message) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }

  const timeZone = body.timeZone || "Asia/Kolkata";
  const currentTimeIso = body.currentTimeIso || new Date().toISOString();
  const memories = Array.isArray(body.memories) ? body.memories : [];
  const history = Array.isArray(body.history) ? body.history.slice(-10) : [];

  const session = await getValidGoogleAccessToken(true);
  const googleStatus = buildGoogleConnectionStatus(session);
  const googleContextSummary = googleStatus.connected
    ? `Connected as ${googleStatus.email || "Google user"} (Calendar read: ${
        googleStatus.hasCalendarRead
      }, Calendar write: ${googleStatus.hasCalendarWrite}, YouTube read: ${
        googleStatus.hasYouTubeRead
      })`
    : "Google account not connected yet.";

  try {
    const ai = getGeminiClient();

    const conversationContents = [
      ...history.map((h) => ({
        role: h.role === "assistant" ? ("model" as const) : ("user" as const),
        parts: [{ text: h.content }],
      })),
      { role: "user" as const, parts: [{ text: message }] },
    ];

    const result = await generateWithModelFallback(ai, {
      contents: conversationContents,
      config: {
        systemInstruction: buildUltronSystemInstruction({
          memories,
          currentTimeIso,
          timeZone,
          googleContextSummary,
        }),
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
            newMemories: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: {
                    type: Type.STRING,
                    enum: [
                      "profile",
                      "goal",
                      "preference",
                      "person",
                      "task",
                    ],
                  },
                  fact: { type: Type.STRING },
                  tags: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ["category", "fact"],
              },
            },
            intent: {
              type: Type.STRING,
              enum: [
                "none",
                "create_calendar_event",
                "read_calendar",
                "read_youtube",
                "draft_youtube_ideas",
                "morning_brief",
              ],
            },
            calendarDraft: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                startIso: { type: Type.STRING },
                endIso: { type: Type.STRING },
                description: { type: Type.STRING },
              },
              required: ["summary", "startIso", "endIso"],
            },
          },
          required: ["reply", "intent"],
        },
      },
    });

    const parsed = JSON.parse(result.text || "{}") as GeminiChatOutput;
    let reply = parsed.reply || "Systems online, Boss.";
    let action: ChatActionPayload | undefined;

    const intent = parsed.intent || "none";

    // Handle Google Calendar create intent
    if (intent === "create_calendar_event" && parsed.calendarDraft) {
      if (!session || !googleStatus.connected) {
        reply =
          "Boss, connect your Google account in the Workspace tab first so I can lock this event into your calendar.";
      } else if (!googleStatus.hasCalendarWrite) {
        action = {
          type: "calendar_upgrade_required",
          pendingCalendarDraft: parsed.calendarDraft,
        };
        reply =
          "Boss, your Google connection is currently read-only. Tap Grant Calendar Write below and I will lock this meeting in immediately.";
      } else {
        const created = await createCalendarEvent(session.accessToken, {
          summary: parsed.calendarDraft.summary,
          startIso: parsed.calendarDraft.startIso,
          endIso: parsed.calendarDraft.endIso,
          description: parsed.calendarDraft.description,
          timeZone,
        });
        action = { type: "calendar_created", calendarEvent: created };
      }
    }

    // Handle read calendar intent
    if (intent === "read_calendar") {
      if (!session || !googleStatus.connected) {
        reply =
          "Boss, your Google Calendar is not connected yet. Link your account in Google Hub and I will pull today's schedule.";
      } else {
        const events = await fetchTodayCalendarEvents(
          session.accessToken,
          timeZone
        );
        action = { type: "calendar_list", calendarEvents: events };
        if (events.length === 0) {
          reply = "Your calendar is completely clear today, Boss. Zero meetings on the radar.";
        } else {
          const concise = events
            .slice(0, 4)
            .map((e) => {
              const t = e.start.includes("T")
                ? new Date(e.start).toLocaleTimeString("en-IN", {
                    hour: "numeric",
                    minute: "2-digit",
                    timeZone,
                  })
                : "All day";
              return `${e.summary} at ${t}`;
            })
            .join(", ");
          reply = `Boss, you have ${events.length} item${
            events.length > 1 ? "s" : ""
          } today: ${concise}.`;
        }
      }
    }

    // Handle YouTube read / ideas intents
    if (intent === "read_youtube" || intent === "draft_youtube_ideas") {
      if (!session || !googleStatus.connected) {
        reply =
          "Boss, connect your Google account in Google Hub first so I can inspect your YouTube channel.";
      } else {
        const overview = await fetchYouTubeOverview(session.accessToken);
        if (intent === "read_youtube") {
          action = {
            type: "youtube_overview",
            youtubeStats: overview.channel,
            youtubeVideos: overview.videos,
          };
          if (overview.channel) {
            reply = `Boss, ${overview.channel.title} is sitting at ${Number(
              overview.channel.subscriberCount
            ).toLocaleString()} subscribers and ${Number(
              overview.channel.viewCount
            ).toLocaleString()} total views across ${
              overview.channel.videoCount
            } videos.`;
          } else {
            reply = "Boss, I couldn't find a YouTube channel on that Google account.";
          }
        } else {
          // Generate ideas + draft comment replies
          const ideaRes = await generateWithModelFallback(ai, {
            contents: `Suggest 3 high-CTR YouTube video ideas and draft replies for top comments. Channel: ${
              overview.channel?.title || "Creator"
            }. Recent videos: ${overview.videos
              .map((v) => v.title)
              .join(" | ")}. Top comments: ${overview.comments
              .slice(0, 3)
              .map(
                (c) =>
                  `[commentId=${c.commentId}][videoId=${c.videoId}][videoTitle="${c.videoTitle}"][author="${c.authorDisplayName}"]: "${c.textDisplay}"`
              )
              .join(" | ")}`,
            config: {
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

          const ytIdeas = JSON.parse(
            ideaRes.text || '{"ideas":[],"draftReplies":[]}'
          ) as YouTubeIdeasPayload;
          action = {
            type: "youtube_ideas",
            youtubeIdeas: ytIdeas,
          };
          reply = `Boss, I cooked up ${ytIdeas.ideas.length} sharp video concepts and ${ytIdeas.draftReplies.length} comment reply drafts. Nothing goes live until you approve.`;
        }
      }
    }

    if (intent === "morning_brief") {
      action = { type: "morning_brief" };
    }

    return NextResponse.json({
      reply,
      newMemories: parsed.newMemories || [],
      action,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to process Gemini chat.",
      },
      { status: 500 }
    );
  }
}
