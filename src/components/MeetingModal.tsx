"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Pause, Play, Square, X } from "lucide-react";

interface SpeechRecognitionResultEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export interface MeetingSummaryResult {
  title: string;
  summary: string;
  decisions: string[];
  actionItems: string[];
  spokenSummary: string;
}

interface MeetingModalProps {
  open: boolean;
  lang: string;
  onClose: () => void;
  onComplete: (result: MeetingSummaryResult, rawTranscript: string) => void;
}

export function MeetingModal({
  open,
  lang,
  onClose,
  onComplete,
}: MeetingModalProps) {
  const [meetingTitle, setMeetingTitle] = useState("Speaker Meeting");
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [summarizing, setSummarizing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const keepAliveRef = useRef(false);

  useEffect(() => {
    if (!open) {
      keepAliveRef.current = false;
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      recRef.current = null;
      const stopTimer = window.setTimeout(() => setIsRecording(false), 0);
      return () => window.clearTimeout(stopTimer);
    }

    const startTimer = window.setTimeout(() => {
      setTranscript("");
      setInterim("");
      setSeconds(0);
      setError(null);
      startCapture();
    }, 0);

    return () => {
      window.clearTimeout(startTimer);
      keepAliveRef.current = false;
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  function startCapture() {
    setError(null);
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setError(
        "Live speech recognition is unavailable in this browser. You can paste or type notes below and summarize."
      );
      return;
    }

    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = lang || "en-IN";
    keepAliveRef.current = true;

    rec.onresult = (event) => {
      let interimChunk = "";
      const finalChunks: string[] = [];
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript?.trim();
        if (!text) continue;
        if (res.isFinal) {
          const stamp = new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          });
          finalChunks.push(`[${stamp}] ${text}`);
        } else {
          interimChunk += `${text} `;
        }
      }
      if (finalChunks.length > 0) {
        setTranscript((prev) =>
          prev ? `${prev}\n${finalChunks.join("\n")}` : finalChunks.join("\n")
        );
      }
      setInterim(interimChunk.trim());
    };

    rec.onerror = (ev) => {
      if (ev.error === "not-allowed") {
        keepAliveRef.current = false;
        setIsRecording(false);
        setError("Microphone permission denied.");
      }
    };

    rec.onend = () => {
      if (keepAliveRef.current) {
        try {
          rec.start();
        } catch {
          setIsRecording(false);
        }
      } else {
        setIsRecording(false);
      }
    };

    try {
      rec.start();
      recRef.current = rec;
      setIsRecording(true);
    } catch {
      setError("Could not start microphone capture.");
    }
  }

  function togglePause() {
    if (isRecording) {
      keepAliveRef.current = false;
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setIsRecording(false);
    } else {
      startCapture();
    }
  }

  async function handleFinishAndSummarize() {
    keepAliveRef.current = false;
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    setIsRecording(false);

    const combined = `${transcript}${interim ? `\n${interim}` : ""}`.trim();
    if (combined.length < 10) {
      setError("Capture or enter a bit more meeting dialogue first, Boss.");
      return;
    }

    setSummarizing(true);
    setError(null);
    try {
      const res = await fetch("/api/meeting/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: combined,
          meetingTitle,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to summarize meeting.");
      }
      onComplete(data as MeetingSummaryResult, combined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Summarization failed.");
    } finally {
      setSummarizing(false);
    }
  }

  if (!open) return null;

  const mins = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secs = String(seconds % 60).padStart(2, "0");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
      <div className="w-full max-w-2xl rounded-3xl border border-[#ff3046]/45 bg-[#08080e] p-5 shadow-[0_0_50px_rgba(255,48,70,0.22)]">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`h-3 w-3 rounded-full ${
                isRecording
                  ? "animate-ping bg-[#ff3046]"
                  : "bg-zinc-500"
              }`}
            />
            <h2 className="font-display text-sm sm:text-base font-semibold tracking-[0.18em] text-white">
              MEETING MODE // SPEAKER CAPTURE
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-[#00f0ff]">
              {mins}:{secs}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <input
            type="text"
            value={meetingTitle}
            onChange={(e) => setMeetingTitle(e.target.value)}
            placeholder="Meeting title (e.g. Product Sync)"
            className="w-full rounded-xl border border-white/10 bg-black/60 px-3.5 py-2 text-sm text-white placeholder-zinc-500 focus:border-[#00f0ff]/60 focus:outline-none"
          />

          <div className="relative">
            <textarea
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              rows={9}
              placeholder="Put your phone/call on speaker. Live transcript will stream here automatically — or paste/edit notes..."
              className="w-full rounded-2xl border border-white/10 bg-black/70 p-3.5 font-mono text-xs leading-relaxed text-zinc-200 placeholder-zinc-500 focus:border-[#ff3046]/60 focus:outline-none"
            />
            {interim && (
              <div className="mt-1.5 rounded-lg border border-[#00f0ff]/25 bg-[#00f0ff]/5 px-3 py-1.5 font-mono text-[11px] text-[#00f0ff]">
                Live: {interim}
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-[#ff3046]/40 bg-[#ff3046]/10 px-3 py-2 text-xs text-[#ff8b99]">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={togglePause}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 cursor-pointer"
            >
              {isRecording ? (
                <>
                  <Pause className="h-3.5 w-3.5 text-[#ff3046]" />
                  Pause Mic
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-[#00f0ff]" />
                  Resume Mic
                </>
              )}
            </button>

            <button
              type="button"
              disabled={summarizing}
              onClick={handleFinishAndSummarize}
              className="inline-flex items-center gap-2 rounded-full border border-[#ff3046]/60 bg-[#ff3046] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[0_0_24px_rgba(255,48,70,0.45)] hover:bg-[#ff4257] disabled:opacity-50 cursor-pointer"
            >
              {summarizing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Summarizing &amp; Saving to Memory...
                </>
              ) : (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  End &amp; Save Summary to Memory
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
