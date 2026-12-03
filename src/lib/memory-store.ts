"use client";

import type { ChatMessage, MemoryCategory, MemoryItem } from "./types";

const MEMORIES_KEY = "ultron_memories_v1";
const WATCHLIST_KEY = "ultron_watchlist_v1";
const CHAT_KEY = "ultron_chat_history_v1";

export const DEFAULT_WATCHLIST = [
  "RELIANCE.NS",
  "TCS.NS",
  "HDFCBANK.NS",
  "NIFTY 50",
  "NVDA",
];

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

export function loadMemories(): MemoryItem[] {
  return safeReadJson<MemoryItem[]>(MEMORIES_KEY, []);
}

export function saveMemories(memories: MemoryItem[]): void {
  safeWriteJson(MEMORIES_KEY, memories);
}

export function upsertExtractedMemories(
  existing: MemoryItem[],
  incoming: Array<{
    category: MemoryCategory;
    fact: string;
    tags?: string[];
  }>,
  source: "auto" | "manual" | "meeting" = "auto"
): { all: MemoryItem[]; added: MemoryItem[] } {
  const now = new Date().toISOString();
  const normalizedExisting = new Set(
    existing.map((m) => m.fact.trim().toLowerCase())
  );

  const added: MemoryItem[] = [];
  for (const item of incoming) {
    const fact = item.fact?.trim();
    if (!fact || fact.length < 3) continue;
    const key = fact.toLowerCase();
    if (normalizedExisting.has(key)) continue;
    normalizedExisting.add(key);

    added.push({
      id:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      category: item.category || "profile",
      fact,
      tags: Array.isArray(item.tags) ? item.tags.slice(0, 6) : [],
      createdAt: now,
      updatedAt: now,
      source,
    });
  }

  const all = [...added, ...existing];
  saveMemories(all);
  return { all, added };
}

export function addManualMemory(
  category: MemoryCategory,
  fact: string,
  tags: string[] = []
): MemoryItem[] {
  const existing = loadMemories();
  const { all } = upsertExtractedMemories(
    existing,
    [{ category, fact, tags }],
    "manual"
  );
  return all;
}

export function updateMemory(
  id: string,
  patch: Partial<Pick<MemoryItem, "category" | "fact" | "tags">>
): MemoryItem[] {
  const existing = loadMemories();
  const updated = existing.map((m) =>
    m.id === id
      ? {
          ...m,
          ...patch,
          updatedAt: new Date().toISOString(),
        }
      : m
  );
  saveMemories(updated);
  return updated;
}

export function deleteMemory(id: string): MemoryItem[] {
  const existing = loadMemories();
  const updated = existing.filter((m) => m.id !== id);
  saveMemories(updated);
  return updated;
}

export function selectRelevantMemories(
  query: string,
  memories: MemoryItem[],
  limit = 16
): MemoryItem[] {
  if (memories.length <= limit) return memories;

  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  const scored = memories.map((m, index) => {
    let score = 0;
    if (m.category === "profile") score += 6;
    if (m.category === "goal") score += 4;
    if (m.category === "preference") score += 3;

    const hay = `${m.fact} ${m.tags.join(" ")} ${m.category}`.toLowerCase();
    for (const token of tokens) {
      if (hay.includes(token)) score += 5;
    }

    // Slight recency boost
    score += Math.max(0, 3 - index * 0.15);
    return { item: m, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
}

export function loadWatchlist(): string[] {
  const saved = safeReadJson<string[]>(WATCHLIST_KEY, []);
  return saved.length > 0 ? saved : DEFAULT_WATCHLIST;
}

export function saveWatchlist(symbols: string[]): string[] {
  const cleaned = Array.from(
    new Set(
      symbols
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length > 0)
    )
  );
  safeWriteJson(WATCHLIST_KEY, cleaned);
  return cleaned;
}

export function loadChatHistory(): ChatMessage[] {
  return safeReadJson<ChatMessage[]>(CHAT_KEY, []);
}

export function saveChatHistory(messages: ChatMessage[]): void {
  // Keep last 60 messages to avoid hitting localStorage limits
  safeWriteJson(CHAT_KEY, messages.slice(-60));
}
