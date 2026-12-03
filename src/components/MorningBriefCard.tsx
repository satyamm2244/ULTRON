"use client";

import {
  AlertTriangle,
  Calendar,
  ExternalLink,
  TrendingUp,
  Video,
} from "lucide-react";
import type { MorningBriefData } from "@/lib/types";

export function MorningBriefCard({ brief }: { brief: MorningBriefData }) {
  return (
    <div className="mt-3 rounded-2xl border border-[#00f0ff]/35 bg-black/75 p-4 shadow-[0_0_25px_rgba(0,240,255,0.08)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-[#00f0ff]" />
          <span className="font-display text-xs tracking-[0.18em] text-[#00f0ff]">
            PRE-MARKET MORNING BRIEF
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-400/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-300">
          <AlertTriangle className="h-3 w-3" />
          {brief.disclaimer}
        </span>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
            <Calendar className="h-3.5 w-3.5 text-[#ff3046]" />
            Today&apos;s Calendar
          </div>
          {brief.calendarEvents.length > 0 ? (
            <ul className="mt-2 space-y-1.5 text-xs text-zinc-200">
              {brief.calendarEvents.slice(0, 5).map((ev) => (
                <li key={ev.id} className="flex items-start justify-between gap-2">
                  <span className="font-medium text-white">{ev.summary}</span>
                  <span className="shrink-0 font-mono text-[11px] text-[#00f0ff]">
                    {ev.start.includes("T")
                      ? new Date(ev.start).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "All day"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-zinc-400">
              {brief.calendarNote || "No meetings scheduled today."}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
            <Video className="h-3.5 w-3.5 text-[#ff3046]" />
            YouTube Pulse
          </div>
          {brief.youtubeStats ? (
            <div className="mt-2 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-black/50 p-2">
                <div className="font-mono text-sm font-bold text-white">
                  {Number(brief.youtubeStats.subscriberCount).toLocaleString()}
                </div>
                <div className="text-[10px] text-zinc-400">Subs</div>
              </div>
              <div className="rounded-lg bg-black/50 p-2">
                <div className="font-mono text-sm font-bold text-white">
                  {Number(brief.youtubeStats.viewCount).toLocaleString()}
                </div>
                <div className="text-[10px] text-zinc-400">Views</div>
              </div>
              <div className="rounded-lg bg-black/50 p-2">
                <div className="font-mono text-sm font-bold text-white">
                  {brief.youtubeStats.videoCount}
                </div>
                <div className="text-[10px] text-zinc-400">Videos</div>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-zinc-400">
              {brief.youtubeNote || "YouTube stats unavailable."}
            </p>
          )}
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.02] p-3">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
            Watchlist:
          </span>
          {brief.watchlist.map((sym) => (
            <span
              key={sym}
              className="rounded border border-[#ff3046]/35 bg-[#ff3046]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#ff8b99]"
            >
              {sym}
            </span>
          ))}
        </div>
        <div className="whitespace-pre-wrap text-xs sm:text-sm leading-relaxed text-zinc-200">
          {brief.marketBriefMarkdown}
        </div>
      </div>

      {brief.sources.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
            Sources:
          </span>
          {brief.sources.map((src) => (
            <a
              key={src.uri}
              href={src.uri}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-[#00f0ff] hover:border-[#00f0ff]/40"
            >
              <span className="max-w-[160px] truncate">{src.title}</span>
              <ExternalLink className="h-2.5 w-2.5 shrink-0" />
            </a>
          ))}
        </div>
      )}

      <div className="mt-3 border-t border-white/10 pt-2 text-center font-mono text-[11px] text-amber-300/90">
        {brief.disclaimer}
      </div>
    </div>
  );
}
