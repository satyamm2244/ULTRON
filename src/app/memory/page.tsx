"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Brain,
  Check,
  Edit3,
  Plus,
  Search,
  Tag,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  DEFAULT_WATCHLIST,
  addManualMemory,
  deleteMemory,
  loadMemories,
  loadWatchlist,
  saveWatchlist,
  updateMemory,
} from "@/lib/memory-store";
import type { MemoryCategory, MemoryItem } from "@/lib/types";

const CATEGORIES: Array<{ value: MemoryCategory; label: string }> = [
  { value: "profile", label: "Profile" },
  { value: "goal", label: "Goal" },
  { value: "preference", label: "Preference" },
  { value: "person", label: "Person" },
  { value: "task", label: "Task" },
  { value: "meeting", label: "Meeting" },
];

export default function MemoryPage() {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [watchlist, setWatchlist] = useState<string[]>(DEFAULT_WATCHLIST);
  const [newTicker, setNewTicker] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<MemoryCategory | "all">("all");

  // Add form
  const [newCategory, setNewCategory] = useState<MemoryCategory>("profile");
  const [newFact, setNewFact] = useState("");
  const [newTags, setNewTags] = useState("");

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState<MemoryCategory>("profile");
  const [editFact, setEditFact] = useState("");
  const [editTags, setEditTags] = useState("");

  useEffect(() => {
    const id = window.setTimeout(() => {
      setMemories(loadMemories());
      setWatchlist(loadWatchlist());
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memories.filter((m) => {
      if (filter !== "all" && m.category !== filter) return false;
      if (!q) return true;
      return (
        m.fact.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q)) ||
        m.category.toLowerCase().includes(q)
      );
    });
  }, [memories, search, filter]);

  function handleAddMemory(e: React.FormEvent) {
    e.preventDefault();
    if (!newFact.trim()) return;
    const tags = newTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const updated = addManualMemory(newCategory, newFact.trim(), tags);
    setMemories(updated);
    setNewFact("");
    setNewTags("");
  }

  function startEdit(m: MemoryItem) {
    setEditingId(m.id);
    setEditCategory(m.category);
    setEditFact(m.fact);
    setEditTags(m.tags.join(", "));
  }

  function handleSaveEdit(id: string) {
    if (!editFact.trim()) return;
    const tags = editTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const updated = updateMemory(id, {
      category: editCategory,
      fact: editFact.trim(),
      tags,
    });
    setMemories(updated);
    setEditingId(null);
  }

  function handleDelete(id: string) {
    setMemories(deleteMemory(id));
  }

  function handleAddTicker(e: React.FormEvent) {
    e.preventDefault();
    if (!newTicker.trim()) return;
    const updated = saveWatchlist([...watchlist, newTicker]);
    setWatchlist(updated);
    setNewTicker("");
  }

  function handleRemoveTicker(sym: string) {
    const updated = saveWatchlist(watchlist.filter((s) => s !== sym));
    setWatchlist(updated);
  }

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-3 py-5 sm:px-5 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-lg sm:text-xl font-bold tracking-[0.16em] text-white">
            <Brain className="h-5 w-5 text-[#ff3046]" />
            MEMORY VAULT
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-400">
            Facts Ultron remembers about you — relevant entries are sent with
            every request.
          </p>
        </div>
        <div className="rounded-full border border-[#00f0ff]/35 bg-[#00f0ff]/10 px-3 py-1 font-mono text-xs text-[#00f0ff]">
          {memories.length} Stored
        </div>
      </div>

      {/* Stock Watchlist for Morning Brief */}
      <section className="rounded-2xl border border-[#00f0ff]/30 bg-black/60 p-4">
        <div className="flex items-center gap-2 font-display text-xs tracking-[0.18em] text-[#00f0ff]">
          <TrendingUp className="h-4 w-4" />
          MORNING BRIEF WATCHLIST
        </div>
        <p className="mt-1 text-xs text-zinc-400">
          Tickers &amp; indices researched with Google Search grounding when you
          tap Morning Brief.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {watchlist.map((sym) => (
            <span
              key={sym}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#ff3046]/45 bg-[#ff3046]/12 px-3 py-1 font-mono text-xs text-[#ff9aa6]"
            >
              {sym}
              <button
                type="button"
                onClick={() => handleRemoveTicker(sym)}
                aria-label={`Remove ${sym}`}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>

        <form onSubmit={handleAddTicker} className="mt-3 flex gap-2">
          <input
            type="text"
            value={newTicker}
            onChange={(e) => setNewTicker(e.target.value)}
            placeholder="Add ticker (e.g. INFY.NS, AAPL, BTC)"
            className="flex-1 rounded-xl border border-white/15 bg-black/70 px-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:border-[#00f0ff]/60 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-xl border border-[#00f0ff]/50 bg-[#00f0ff]/15 px-3.5 py-1.5 text-xs font-medium text-[#00f0ff] hover:bg-[#00f0ff]/25 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </form>
      </section>

      {/* Add Manual Memory */}
      <section className="rounded-2xl border border-white/10 bg-black/60 p-4">
        <h2 className="font-mono text-xs uppercase tracking-[0.18em] text-zinc-300">
          Add Memory Manually
        </h2>
        <form onSubmit={handleAddMemory} className="mt-3 grid gap-2.5 sm:grid-cols-12">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
            className="sm:col-span-3 rounded-xl border border-white/15 bg-black/80 px-3 py-2 text-xs text-white focus:border-[#ff3046]/60 focus:outline-none"
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={newFact}
            onChange={(e) => setNewFact(e.target.value)}
            placeholder="Fact (e.g. I record YouTube videos every Sunday morning)"
            className="sm:col-span-6 rounded-xl border border-white/15 bg-black/80 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-[#ff3046]/60 focus:outline-none"
          />

          <input
            type="text"
            value={newTags}
            onChange={(e) => setNewTags(e.target.value)}
            placeholder="Tags (comma-separated)"
            className="sm:col-span-3 rounded-xl border border-white/15 bg-black/80 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-[#ff3046]/60 focus:outline-none"
          />

          <div className="sm:col-span-12 flex justify-end">
            <button
              type="submit"
              disabled={!newFact.trim()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#ff3046] px-4 py-2 text-xs font-semibold text-white hover:bg-[#ff475c] disabled:opacity-40 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Save Memory
            </button>
          </div>
        </form>
      </section>

      {/* Search & Category Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search memories..."
            className="w-full rounded-full border border-white/15 bg-black/70 py-2 pl-9 pr-4 text-xs text-white placeholder-zinc-500 focus:border-[#00f0ff]/60 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`rounded-full px-3 py-1.5 font-mono text-[11px] cursor-pointer ${
              filter === "all"
                ? "bg-[#ff3046] text-white"
                : "border border-white/10 bg-white/5 text-zinc-400 hover:text-white"
            }`}
          >
            All
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setFilter(c.value)}
              className={`rounded-full px-3 py-1.5 font-mono text-[11px] cursor-pointer ${
                filter === c.value
                  ? "bg-[#ff3046] text-white"
                  : "border border-white/10 bg-white/5 text-zinc-400 hover:text-white"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Memory List */}
      <section className="space-y-2.5 pb-10">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-black/40 p-8 text-center text-sm text-zinc-400">
            No memories match yet. Chat with Ultron or add facts above, Boss.
          </div>
        ) : (
          filtered.map((mem) => (
            <div
              key={mem.id}
              className="rounded-2xl border border-white/10 bg-black/65 p-4 transition-colors hover:border-[#ff3046]/35"
            >
              {editingId === mem.id ? (
                <div className="space-y-2.5">
                  <div className="grid gap-2 sm:grid-cols-4">
                    <select
                      value={editCategory}
                      onChange={(e) =>
                        setEditCategory(e.target.value as MemoryCategory)
                      }
                      className="rounded-xl border border-white/15 bg-black px-3 py-1.5 text-xs text-white"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={editTags}
                      onChange={(e) => setEditTags(e.target.value)}
                      placeholder="Tags (comma-separated)"
                      className="sm:col-span-3 rounded-xl border border-white/15 bg-black px-3 py-1.5 text-xs text-white"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={editFact}
                    onChange={(e) => setEditFact(e.target.value)}
                    className="w-full rounded-xl border border-[#00f0ff]/40 bg-black p-2.5 text-sm text-white focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-full border border-white/15 px-3 py-1 text-xs text-zinc-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(mem.id)}
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-3.5 py-1 text-xs font-semibold text-black cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-[#ff3046]/40 bg-[#ff3046]/15 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[#ff8b99]">
                        {mem.category}
                      </span>
                      {mem.source && (
                        <span className="font-mono text-[10px] uppercase text-zinc-500">
                          via {mem.source}
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-zinc-500">
                        {new Date(mem.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-sm text-zinc-100 leading-relaxed">
                      {mem.fact}
                    </p>
                    {mem.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {mem.tags.map((t, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-zinc-400"
                          >
                            <Tag className="h-2.5 w-2.5 text-[#00f0ff]" />
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(mem)}
                      aria-label="Edit memory"
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-[#00f0ff] cursor-pointer"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(mem.id)}
                      aria-label="Delete memory"
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-[#ff3046]/15 hover:text-[#ff3046] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </section>
    </main>
  );
}
