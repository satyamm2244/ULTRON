import { NextRequest, NextResponse } from "next/server";
import { generateWithModelFallback, getGeminiClient } from "@/lib/gemini";
import {
  buildGoogleConnectionStatus,
  getValidGoogleAccessToken,
} from "@/lib/google-auth";
import {
  fetchTodayCalendarEvents,
  fetchYouTubeOverview,
} from "@/lib/google-apis";
import type {
  CalendarEventSummary,
  MorningBriefData,
  YouTubeChannelStats,
} from "@/lib/types";

const DISCLAIMER = "General info, not investment advice";

export async function POST(request: NextRequest) {
  let body: { watchlist?: string[]; timeZone?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const timeZone = body.timeZone || "Asia/Kolkata";
  const watchlist =
    Array.isArray(body.watchlist) && body.watchlist.length > 0
      ? body.watchlist.slice(0, 12)
      : ["RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "NIFTY 50", "NVDA"];

  // 1. Fetch Calendar + YouTube in parallel if Google is connected
  const session = await getValidGoogleAccessToken(true);
  const status = buildGoogleConnectionStatus(session);

  let calendarEvents: CalendarEventSummary[] = [];
  let calendarNote: string | undefined;
  let youtubeStats: YouTubeChannelStats | null = null;
  let youtubeNote: string | undefined;

  if (session && status.connected) {
    const [calRes, ytRes] = await Promise.allSettled([
      status.hasCalendarRead
        ? fetchTodayCalendarEvents(session.accessToken, timeZone)
        : Promise.reject(new Error("Calendar read scope not granted.")),
      status.hasYouTubeRead
        ? fetchYouTubeOverview(session.accessToken)
        : Promise.reject(new Error("YouTube read scope not granted.")),
    ]);

    if (calRes.status === "fulfilled") {
      calendarEvents = calRes.value;
    } else {
      calendarNote = calRes.reason?.message || "Could not load calendar.";
    }

    if (ytRes.status === "fulfilled") {
      youtubeStats = ytRes.value.channel;
      if (!youtubeStats) youtubeNote = "No YouTube channel found on account.";
    } else {
      youtubeNote = ytRes.reason?.message || "Could not load YouTube stats.";
    }
  } else {
    calendarNote = "Connect Google to include today's meetings.";
    youtubeNote = "Connect Google to include channel pulse.";
  }

  // 2. Use Gemini 2.5 Flash + Google Search grounding for live watchlist market brief
  try {
    const ai = getGeminiClient();
    const todayStr = new Date().toLocaleDateString("en-IN", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone,
    });

    const calendarSummaryText =
      calendarEvents.length > 0
        ? calendarEvents.map((e) => `${e.summary} (${e.start})`).join("; ")
        : calendarNote || "No meetings today";

    const ytSummaryText = youtubeStats
      ? `${youtubeStats.title}: ${youtubeStats.subscriberCount} subscribers, ${youtubeStats.viewCount} views, ${youtubeStats.videoCount} videos`
      : youtubeNote || "Unavailable";

    const prompt = `Today is ${todayStr} (${timeZone}).
Prepare Boss's pre-market Morning Brief.

1) Watchlist tickers/indices to research via Google Search right now: ${watchlist.join(
      ", "
    )}.
Summarize the latest relevant market/news catalysts, pre-market sentiment, and key price context for each ticker concisely in clean bullet points.

2) Also weave a 2-3 sentence spoken briefing at the very top prefixed with "SPOKEN:" (plain text, no markdown, calling user Boss) covering today's calendar (${calendarSummaryText}), YouTube (${ytSummaryText}), and the top watchlist takeaway.

3) End your response with the exact line: "${DISCLAIMER}".`;

    let response;
    let groundingFallbackNote = "";
    try {
      response = await generateWithModelFallback(ai, {
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          systemInstruction:
            "You are ULTRON delivering a sharp, grounded pre-market morning briefing to Boss. Use Google Search grounding for fresh market news. Never invent prices or fabricate news. Always include 'General info, not investment advice' and avoid buy/sell recommendations.",
        },
      });
    } catch (groundingErr) {
      const msg =
        groundingErr instanceof Error
          ? groundingErr.message
          : String(groundingErr);
      if (
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("quota") ||
        msg.includes("googleSearch")
      ) {
        groundingFallbackNote =
          "\n\nNote: Live Google Search grounding quota is currently limited on this Gemini API tier; showing general pre-market watchlist checklist instead of live quotes.";
        response = await generateWithModelFallback(ai, {
          contents: `Today is ${todayStr} (${timeZone}). Give Boss a concise pre-market checklist and key themes to monitor for watchlist (${watchlist.join(
            ", "
          )}) without inventing live prices. Start the very first line with "SPOKEN: " followed by 2 short plain-text sentences summarizing today's calendar (${calendarSummaryText}) and YouTube (${ytSummaryText}). Do not repeat SPOKEN anywhere else. End with "${DISCLAIMER}".`,
          config: {
            systemInstruction:
              "You are ULTRON. Do NOT fabricate live stock prices or breaking news. Always include 'General info, not investment advice'.",
          },
        });
      } else {
        throw groundingErr;
      }
    }

    const rawText = response.text || "";
    const lines = rawText.split("\n");
    let spokenSummary = `Good morning, Boss. Your brief is ready for ${watchlist.join(
      ", "
    )}. ${DISCLAIMER}.`;
    const bodyLines: string[] = [];

    for (const line of lines) {
      if (line.trim().toUpperCase().startsWith("SPOKEN:")) {
        spokenSummary = line.replace(/^SPOKEN:\s*/i, "").trim();
      } else {
        bodyLines.push(line);
      }
    }

    let marketBriefMarkdown = `${bodyLines.join("\n").trim()}${groundingFallbackNote}`;
    if (!marketBriefMarkdown.toLowerCase().includes("not investment advice")) {
      marketBriefMarkdown = `${marketBriefMarkdown}\n\n_${DISCLAIMER}_`;
    }

    // Extract grounding chunks for source citations
    const chunks =
      response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources: { title: string; uri: string }[] = [];
    const seenUris = new Set<string>();
    for (const chunk of chunks) {
      const uri = chunk.web?.uri;
      const title = chunk.web?.title || uri;
      if (uri && title && !seenUris.has(uri)) {
        seenUris.add(uri);
        sources.push({ title, uri });
      }
    }

    const payload: MorningBriefData = {
      generatedAt: new Date().toISOString(),
      disclaimer: DISCLAIMER,
      spokenSummary,
      calendarEvents,
      calendarNote,
      youtubeStats,
      youtubeNote,
      watchlist,
      marketBriefMarkdown,
      sources: sources.slice(0, 6),
    };

    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to generate grounded Morning Brief.",
      },
      { status: 500 }
    );
  }
}
