import { NextRequest, NextResponse } from "next/server";
import { Type } from "@google/genai";
import { generateWithModelFallback, getGeminiClient } from "@/lib/gemini";

interface MeetingSummaryResponse {
  title: string;
  summary: string;
  decisions: string[];
  actionItems: string[];
  spokenSummary: string;
}

export async function POST(request: NextRequest) {
  let body: { transcript?: string; meetingTitle?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const transcript = body.transcript?.trim();
  if (!transcript || transcript.length < 10) {
    return NextResponse.json(
      { error: "Meeting transcript is too short to summarize." },
      { status: 400 }
    );
  }

  try {
    const ai = getGeminiClient();
    const res = await generateWithModelFallback(ai, {
      contents: `Meeting context/title: ${
        body.meetingTitle || "Live Speaker Meeting"
      }\n\nTranscript:\n${transcript.slice(0, 24000)}`,
      config: {
        systemInstruction:
          "You are ULTRON, summarizing a live meeting Boss just had on speaker. Produce a crisp executive summary, key decisions, clear action items (with owner/timing if mentioned), and a 2-sentence spokenSummary addressed to Boss without markdown.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            decisions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            actionItems: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            spokenSummary: { type: Type.STRING },
          },
          required: [
            "title",
            "summary",
            "decisions",
            "actionItems",
            "spokenSummary",
          ],
        },
      },
    });

    const parsed = JSON.parse(res.text || "{}") as MeetingSummaryResponse;
    return NextResponse.json(parsed);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to summarize meeting transcript.",
      },
      { status: 500 }
    );
  }
}
