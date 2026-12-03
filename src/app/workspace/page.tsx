"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  ExternalLink,
  Globe,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Video,
} from "lucide-react";
import type {
  CalendarEventSummary,
  DraftCommentReply,
  GoogleConnectionStatus,
  YouTubeChannelStats,
  YouTubeCommentItem,
  YouTubeIdeasPayload,
  YouTubeVideoSummary,
} from "@/lib/types";

export default function WorkspacePage() {
  const [status, setStatus] = useState<GoogleConnectionStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [events, setEvents] = useState<CalendarEventSummary[]>([]);
  const [ytChannel, setYtChannel] = useState<YouTubeChannelStats | null>(null);
  const [ytVideos, setYtVideos] = useState<YouTubeVideoSummary[]>([]);
  const [ytComments, setYtComments] = useState<YouTubeCommentItem[]>([]);
  const [ytIdeas, setYtIdeas] = useState<YouTubeIdeasPayload | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [generatingIdeas, setGeneratingIdeas] = useState(false);
  const [postingId, setPostingId] = useState<string | null>(null);
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [upgradeMode, setUpgradeMode] = useState<
    "calendar_write" | "youtube_write" | null
  >(null);

  // Quick Calendar event form
  const [evSummary, setEvSummary] = useState("");
  const [evDateTime, setEvDateTime] = useState("");
  const [creatingEvent, setCreatingEvent] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    setError(null);
    const timeZone =
      Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";

    try {
      const [calRes, ytRes] = await Promise.all([
        fetch(`/api/google/calendar?timeZone=${encodeURIComponent(timeZone)}`),
        fetch("/api/google/youtube"),
      ]);

      if (calRes.ok) {
        const calData = (await calRes.json()) as {
          events: CalendarEventSummary[];
        };
        setEvents(calData.events || []);
      }

      if (ytRes.ok) {
        const ytData = (await ytRes.json()) as {
          channel: YouTubeChannelStats | null;
          videos: YouTubeVideoSummary[];
          comments: YouTubeCommentItem[];
        };
        setYtChannel(ytData.channel);
        setYtVideos(ytData.videos || []);
        setYtComments(ytData.comments || []);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load Google data."
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch("/api/auth/google/status");
      if (res.ok) {
        const s = (await res.json()) as GoogleConnectionStatus;
        setStatus(s);
        if (s.connected) {
          await loadWorkspaceData();
        }
      }
    } finally {
      setLoadingStatus(false);
    }
  }, [loadWorkspaceData]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthErr = params.get("google_error");
    const timer = window.setTimeout(() => {
      if (oauthErr) {
        setError(`Google OAuth error: ${oauthErr}`);
      }
      void refreshStatus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshStatus]);

  async function handleDisconnect() {
    await fetch("/api/auth/google/status", { method: "DELETE" });
    setEvents([]);
    setYtChannel(null);
    setYtVideos([]);
    setYtComments([]);
    setYtIdeas(null);
    await refreshStatus();
  }

  async function handleGenerateIdeas() {
    setGeneratingIdeas(true);
    setError(null);
    try {
      const res = await fetch("/api/google/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ideas" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate ideas.");
      setYtIdeas(data as YouTubeIdeasPayload);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not generate ideas."
      );
    } finally {
      setGeneratingIdeas(false);
    }
  }

  async function handleApproveReply(draft: DraftCommentReply) {
    const text = draftEdits[draft.commentId] ?? draft.suggestedReply;
    setPostingId(draft.commentId);
    setError(null);
    try {
      const res = await fetch("/api/google/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reply",
          parentCommentId: draft.commentId,
          replyText: text,
          approved: true,
        }),
      });
      const data = await res.json();
      if (res.status === 403 && data.needsUpgrade === "youtube_write") {
        setUpgradeMode("youtube_write");
        setError(
          "YouTube write permission is required before posting an approved reply."
        );
        return;
      }
      if (!res.ok) throw new Error(data.error || "Failed to post reply.");

      setYtIdeas((prev) =>
        prev
          ? {
              ...prev,
              draftReplies: prev.draftReplies.map((r) =>
                r.commentId === draft.commentId ? { ...r, posted: true } : r
              ),
            }
          : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to post reply.");
    } finally {
      setPostingId(null);
    }
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!evSummary.trim() || !evDateTime) return;
    setCreatingEvent(true);
    setError(null);

    try {
      const start = new Date(evDateTime);
      const end = new Date(start.getTime() + 30 * 60 * 1000);
      const timeZone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";

      const res = await fetch("/api/google/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          summary: evSummary.trim(),
          startIso: start.toISOString(),
          endIso: end.toISOString(),
          timeZone,
        }),
      });
      const data = await res.json();
      if (res.status === 403 && data.needsUpgrade === "calendar_write") {
        setUpgradeMode("calendar_write");
        setError(
          "Calendar write permission is required to create new events."
        );
        return;
      }
      if (!res.ok) throw new Error(data.error || "Failed to create event.");
      setEvSummary("");
      setEvDateTime("");
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create event.");
    } finally {
      setCreatingEvent(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-3 py-5 sm:px-5 space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-lg sm:text-xl font-bold tracking-[0.16em] text-white">
            <Globe className="h-5 w-5 text-[#00f0ff]" />
            GOOGLE COMMAND HUB
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-400">
            Read-only OAuth scopes first. Upgrade write scopes only when you
            want Ultron to create events or post approved replies.
          </p>
        </div>

        {status?.connected && (
          <button
            type="button"
            onClick={loadWorkspaceData}
            disabled={loadingData}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingData ? "animate-spin" : ""}`}
            />
            Sync Now
          </button>
        )}
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ff3046]/50 bg-[#ff3046]/10 px-4 py-2.5 text-xs text-[#ff9aa6]">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          {upgradeMode && (
            <a
              href={`/api/auth/google?mode=${upgradeMode}&returnTo=/workspace`}
              className="rounded-full bg-[#ff3046] px-3 py-1 font-semibold text-white hover:bg-[#ff465b]"
            >
              {upgradeMode === "calendar_write"
                ? "Grant Calendar Write Access"
                : "Grant YouTube Reply Access"}
            </a>
          )}
        </div>
      )}

      {/* OAuth Connection Card */}
      <section className="rounded-2xl border border-white/10 bg-black/65 p-5">
        {loadingStatus ? (
          <div className="flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-[#00f0ff]" />
            Checking Google OAuth session...
          </div>
        ) : !status?.configured ? (
          <div className="space-y-2 text-xs sm:text-sm text-amber-200">
            <div className="font-semibold text-amber-300">
              Google OAuth Credentials Not Configured Yet
            </div>
            <p className="text-zinc-300">
              Add <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>
              , and <code>AUTH_SECRET</code> to <code>.env.local</code> (and
              Vercel environment variables) to enable YouTube &amp; Calendar.
            </p>
          </div>
        ) : !status.connected ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 font-medium text-white">
                <ShieldCheck className="h-4 w-4 text-[#00f0ff]" />
                Connect Google (Read-Only Scopes First)
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Requests <code>youtube.readonly</code> and{" "}
                <code>calendar.readonly</code> first. No writes without your
                explicit upgrade.
              </p>
            </div>
            <a
              href="/api/auth/google?mode=readonly&returnTo=/workspace"
              className="inline-flex items-center gap-2 rounded-full bg-[#ff3046] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[0_0_24px_rgba(255,48,70,0.45)] hover:bg-[#ff455a]"
            >
              Sign in with Google
            </a>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span>{status.name || status.email}</span>
                {status.email && (
                  <span className="font-mono text-xs text-zinc-400">
                    ({status.email})
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
                  Calendar Read: {status.hasCalendarRead ? "ON" : "OFF"}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 ${
                    status.hasCalendarWrite
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : "border-white/15 bg-white/5 text-zinc-400"
                  }`}
                >
                  Calendar Write: {status.hasCalendarWrite ? "ON" : "Read-Only"}
                </span>
                <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
                  YouTube Read: {status.hasYouTubeRead ? "ON" : "OFF"}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 ${
                    status.hasYouTubeWrite
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : "border-white/15 bg-white/5 text-zinc-400"
                  }`}
                >
                  YouTube Reply Write:{" "}
                  {status.hasYouTubeWrite ? "ON" : "Read-Only"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!status.hasCalendarWrite && (
                <a
                  href="/api/auth/google?mode=calendar_write&returnTo=/workspace"
                  className="rounded-full border border-[#00f0ff]/45 bg-[#00f0ff]/10 px-3 py-1.5 text-xs text-[#00f0ff] hover:bg-[#00f0ff]/20"
                >
                  + Enable Calendar Write
                </a>
              )}
              {!status.hasYouTubeWrite && (
                <a
                  href="/api/auth/google?mode=youtube_write&returnTo=/workspace"
                  className="rounded-full border border-[#ff3046]/45 bg-[#ff3046]/10 px-3 py-1.5 text-xs text-[#ff8b99] hover:bg-[#ff3046]/20"
                >
                  + Enable Comment Replies
                </a>
              )}
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Disconnect
              </button>
            </div>
          </div>
        )}
      </section>

      {status?.connected && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Calendar Column */}
          <section className="lg:col-span-5 space-y-4 rounded-2xl border border-white/10 bg-black/60 p-4">
            <div className="flex items-center gap-2 font-display text-xs tracking-[0.18em] text-[#00f0ff]">
              <Calendar className="h-4 w-4" />
              TODAY&apos;S CALENDAR
            </div>

            {events.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No events on today&apos;s primary calendar.
              </p>
            ) : (
              <ul className="space-y-2">
                {events.map((ev) => (
                  <li
                    key={ev.id}
                    className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-white">
                        {ev.summary}
                      </span>
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#00f0ff]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-[#00f0ff]">
                      {ev.start.includes("T")
                        ? `${new Date(ev.start).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })} - ${new Date(ev.end).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}`
                        : "All Day"}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <form
              onSubmit={handleCreateEvent}
              className="border-t border-white/10 pt-3 space-y-2"
            >
              <div className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                Quick Create Event
              </div>
              <input
                type="text"
                value={evSummary}
                onChange={(e) => setEvSummary(e.target.value)}
                placeholder="Meeting title"
                className="w-full rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-[#00f0ff]/60 focus:outline-none"
              />
              <input
                type="datetime-local"
                value={evDateTime}
                onChange={(e) => setEvDateTime(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-xs text-white focus:border-[#00f0ff]/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={creatingEvent || !evSummary.trim() || !evDateTime}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#ff3046] px-4 py-2 text-xs font-semibold text-white hover:bg-[#ff465b] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                {creatingEvent ? "Scheduling..." : "Create Calendar Event"}
              </button>
            </form>
          </section>

          {/* YouTube Column */}
          <section className="lg:col-span-7 space-y-4 rounded-2xl border border-white/10 bg-black/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display text-xs tracking-[0.18em] text-[#ff3046]">
                <Video className="h-4 w-4" />
                YOUTUBE STUDIO INTEL
              </div>
              <button
                type="button"
                onClick={handleGenerateIdeas}
                disabled={generatingIdeas || !ytChannel}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#00f0ff]/45 bg-[#00f0ff]/10 px-3.5 py-1.5 text-xs font-medium text-[#00f0ff] hover:bg-[#00f0ff]/20 disabled:opacity-40 cursor-pointer"
              >
                {generatingIdeas ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Suggest Video Ideas &amp; Draft Replies
              </button>
            </div>

            {ytChannel ? (
              <>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="font-semibold text-white">
                    {ytChannel.title}
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center font-mono">
                    <div className="rounded-lg bg-black/60 p-2">
                      <div className="text-base font-bold text-white">
                        {Number(ytChannel.subscriberCount).toLocaleString()}
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        Subscribers
                      </div>
                    </div>
                    <div className="rounded-lg bg-black/60 p-2">
                      <div className="text-base font-bold text-white">
                        {Number(ytChannel.viewCount).toLocaleString()}
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        Total Views
                      </div>
                    </div>
                    <div className="rounded-lg bg-black/60 p-2">
                      <div className="text-base font-bold text-white">
                        {ytChannel.videoCount}
                      </div>
                      <div className="text-[10px] text-zinc-400">Videos</div>
                    </div>
                  </div>
                </div>

                {ytVideos.length > 0 && (
                  <div>
                    <div className="mb-2 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                      Latest Videos
                    </div>
                    <div className="space-y-2">
                      {ytVideos.map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium text-white">
                              {v.title}
                            </div>
                            <div className="font-mono text-[10px] text-zinc-500">
                              {new Date(v.publishedAt).toLocaleDateString()}
                            </div>
                          </div>
                          <div className="shrink-0 text-right font-mono text-[11px] text-[#00f0ff]">
                            {Number(v.viewCount).toLocaleString()} views
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {ytComments.length > 0 && !ytIdeas && (
                  <div>
                    <div className="mb-2 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                      Top Comments
                    </div>
                    <div className="space-y-2">
                      {ytComments.slice(0, 4).map((c) => (
                        <div
                          key={c.commentId}
                          className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 text-xs"
                        >
                          <div className="text-[11px] text-zinc-400">
                            <strong className="text-zinc-200">
                              {c.authorDisplayName}
                            </strong>{" "}
                            on <em>{c.videoTitle}</em>
                          </div>
                          <p className="mt-1 text-zinc-200">{c.textDisplay}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {ytIdeas && (
                  <div className="space-y-4 border-t border-white/10 pt-3">
                    <div>
                      <div className="mb-2 font-mono text-[11px] uppercase tracking-wider text-[#00f0ff]">
                        Ultron Video Concepts
                      </div>
                      <div className="space-y-2">
                        {ytIdeas.ideas.map((idea, i) => (
                          <div
                            key={i}
                            className="rounded-xl border border-[#00f0ff]/25 bg-[#00f0ff]/5 p-3 text-xs"
                          >
                            <div className="font-semibold text-white">
                              {idea.title}
                            </div>
                            <div className="mt-1 text-zinc-300">
                              <strong>Hook:</strong> {idea.hook}
                            </div>
                            <div className="mt-0.5 text-zinc-400">
                              <strong>Angle:</strong> {idea.angle}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {ytIdeas.draftReplies.length > 0 && (
                      <div>
                        <div className="mb-2 font-mono text-[11px] uppercase tracking-wider text-[#ff7b8a]">
                          Draft Comment Replies (Approve Before Posting)
                        </div>
                        <div className="space-y-2.5">
                          {ytIdeas.draftReplies.map((d) => (
                            <div
                              key={d.commentId}
                              className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs"
                            >
                              <div className="text-[11px] text-zinc-400">
                                <strong className="text-zinc-200">
                                  {d.authorDisplayName}
                                </strong>{" "}
                                on <em>{d.videoTitle}</em>: &ldquo;
                                {d.originalComment}&rdquo;
                              </div>
                              <textarea
                                rows={2}
                                disabled={d.posted}
                                value={
                                  draftEdits[d.commentId] ?? d.suggestedReply
                                }
                                onChange={(e) =>
                                  setDraftEdits((prev) => ({
                                    ...prev,
                                    [d.commentId]: e.target.value,
                                  }))
                                }
                                className="mt-2 w-full rounded-lg border border-white/15 bg-black/75 p-2 text-xs text-white focus:border-[#00f0ff]/60 focus:outline-none"
                              />
                              <div className="mt-2 flex justify-end">
                                {d.posted ? (
                                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-400">
                                    <Check className="h-3.5 w-3.5" />
                                    Approved &amp; Posted
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={postingId === d.commentId}
                                    onClick={() => handleApproveReply(d)}
                                    className="rounded-full bg-[#ff3046] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#ff465b] disabled:opacity-50 cursor-pointer"
                                  >
                                    {postingId === d.commentId
                                      ? "Posting..."
                                      : "Approve & Post Reply"}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-zinc-400">
                No YouTube channel found on this Google account.
              </p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
