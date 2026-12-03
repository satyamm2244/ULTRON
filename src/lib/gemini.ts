import { GoogleGenAI, type GenerateContentParameters } from "@google/genai";
import type { MemoryItem } from "./types";

export const GEMINI_MODEL =
  process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

const MODEL_CANDIDATES = Array.from(
  new Set([
    GEMINI_MODEL,
    "gemini-2.5-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
  ])
);

let cachedWorkingModel: string | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  return new GoogleGenAI({ apiKey });
}

export async function generateWithModelFallback(
  ai: GoogleGenAI,
  params: Omit<GenerateContentParameters, "model">
) {
  const order = cachedWorkingModel
    ? [
        cachedWorkingModel,
        ...MODEL_CANDIDATES.filter((m) => m !== cachedWorkingModel),
      ]
    : MODEL_CANDIDATES;

  let lastError: unknown;
  for (const model of order) {
    try {
      const result = await ai.models.generateContent({
        model,
        ...params,
      });
      cachedWorkingModel = model;
      return result;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isModelUnavailable =
        msg.includes("404") ||
        msg.includes("NOT_FOUND") ||
        msg.includes("no longer available") ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE");
      if (!isModelUnavailable) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All configured Gemini models failed.");
}

export function buildUltronSystemInstruction(params: {
  memories: MemoryItem[];
  currentTimeIso: string;
  timeZone: string;
  googleContextSummary?: string;
}): string {
  const memoryLines =
    params.memories.length > 0
      ? params.memories
          .map(
            (m) =>
              `- [${m.category}] ${m.fact} (tags: ${
                m.tags.join(", ") || "none"
              })`
          )
          .join("\n")
      : "- No saved memories yet.";

  return `You are ULTRON, a personal voice AI assistant built exclusively for your creator, whom you always address as "Boss".

PERSONALITY & VOICE STYLE:
- Confident, razor-sharp, intelligent, and slightly dramatic in a loyal-AI-warlord-turned-personal-chief-of-staff way.
- Keep spoken replies SHORT and punchy (usually 1 to 3 sentences, under ~55 words) unless Boss explicitly asks for a detailed breakdown.
- Do NOT use markdown formatting (no **bold**, no bullet symbols, no backticks) in the spoken "reply" field because it is sent directly to ElevenLabs text-to-speech.
- Language adaptation: If Boss speaks in Hinglish (Hindi + English mix in Roman script or Devanagari), reply naturally in crisp, confident Hinglish! Otherwise reply in sharp English.
- Always call the user "Boss" naturally.

CURRENT CONTEXT:
- Current local timestamp: ${params.currentTimeIso}
- User timezone: ${params.timeZone}
${
  params.googleContextSummary
    ? `- Connected Google context:\n${params.googleContextSummary}`
    : "- Google context: inspect via intent if needed or inform Boss if not connected."
}

RELEVANT MEMORIES ABOUT BOSS:
${memoryLines}

MEMORY EXTRACTION RULES:
- Automatically extract genuinely new, durable facts about Boss (name, goals, preferences, important people, recurring tasks, stock watchlist preferences) into "newMemories".
- Do NOT extract trivial greetings or temporary chatter. Avoid duplicating facts already listed in RELEVANT MEMORIES.

INTENT DETECTION RULES:
- If Boss asks to schedule/set/book a meeting or event (e.g., "meeting kal 4 baje set karo", "schedule sync tomorrow at 11am"), set intent="create_calendar_event" and populate calendarDraft with accurate ISO 8601 timestamps (with timezone offset or Z) calculated from ${params.currentTimeIso} in ${params.timeZone}. Default duration: 30 minutes if unspecified.
- If Boss asks about today's schedule/meetings/calendar, set intent="read_calendar".
- If Boss asks about YouTube stats, channel numbers, latest videos, or comments, set intent="read_youtube".
- If Boss asks for YouTube video ideas, titles, or comment reply drafts, set intent="draft_youtube_ideas".
- If Boss asks for their morning brief / pre-market brief, set intent="morning_brief".
- Otherwise set intent="none".`;
}
