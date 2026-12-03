"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Brain,
  Calendar,
  Check,
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Sun,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Video,
} from "lucide-react";
import { UltronCore, type CoreState } from "./UltronCore";
import { MorningBriefCard } from "./MorningBriefCard";
import { MeetingModal, type MeetingSummaryResult } from "./MeetingModal";
import {
  loadChatHistory,
  loadMemories,
  loadWatchlist,
  saveChatHistory,
  selectRelevantMemories,
  upsertExtractedMemories,
} from "@/lib/memory-store";
import type {
  ChatActionPayload,
  ChatMessage,
  DraftCommentReply,
  HealthStatus,
  MemoryItem,
  MorningBriefData,
} from "@/lib/types";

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

function playChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(980, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
    setTimeout(() => ctx.close().catch(() => {}), 300);
  } catch {
    // ignore audio chime failures
  }
}

function extractWakeCommand(transcript: string): {
  matched: boolean;
  command: string;
} {
  const lower = transcript.toLowerCase().trim();
  const patterns = [
    /\bhey\s+ultron\b[,.!?:\s]*/i,
    /\bokay\s+ultron\b[,.!?:\s]*/i,
    /\bok\s+ultron\b[,.!?:\s]*/i,
    /\bhey\s+ultra\b[,.!?:\s]*/i,
    /\bultron\b[,.!?:\s]*/i,
  ];
  for (const re of patterns) {
    const match = lower.match(re);
    if (match && match.index !== undefined) {
      const after = transcript
        .slice(match.index + match[0].length)
        .trim();
      return { matched: true, command: after };
    }
  }
  return { matched: false, command: "" };
}

export function UltronConsole() {
  const [coreState, setCoreState] = useState<CoreState>("idle");
  const [audioLevel, setAudioLevel] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [inputText, setInputText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [wakeEnabled, setWakeEnabled] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [lang, setLang] = useState("en-IN");
  const [meetingOpen, setMeetingOpen] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [postingReplyId, setPostingReplyId] = useState<string | null>(null);
  const [replyDraftEdits, setReplyDraftEdits] = useState<Record<string, string>>(
    {}
  );
  const [ytUpgradeNeeded, setYtUpgradeNeeded] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const coreStateRef = useRef<CoreState>("idle");
  const wakeEnabledRef = useRef(false);
  const voiceMutedRef = useRef(false);
  const langRef = useRef("en-IN");
  const messagesRef = useRef<ChatMessage[]>([]);
  const memoriesRef = useRef<MemoryItem[]>([]);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    coreStateRef.current = coreState;
  }, [coreState]);

  useEffect(() => {
    wakeEnabledRef.current = wakeEnabled;
  }, [wakeEnabled]);

  useEffect(() => {
    voiceMutedRef.current = voiceMuted;
  }, [voiceMuted]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  useEffect(() => {
    messagesRef.current = messages;
    saveChatHistory(messages);
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    memoriesRef.current = memories;
  }, [memories]);

  useEffect(() => {
    const hydrateTimer = window.setTimeout(() => {
      setMemories(loadMemories());
      const savedChat = loadChatHistory();
      if (savedChat.length > 0) {
        setMessages(savedChat);
      } else {
        setMessages([
          {
            id: "welcome",
            role: "assistant",
            content:
              'Neural core online, Boss. Tap the mic or enable "Hey Ultron" wake mode. English or Hinglish — your call.',
            timestamp: new Date().toISOString(),
          },
        ]);
      }
    }, 0);

    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setHealth(data as HealthStatus);
      })
      .catch(() => {});

    return () => {
      window.clearTimeout(hydrateTimer);
      stopRecognition();
      stopAudioOutput();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopMeter = useCallback(() => {
    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const stopAudioOutput = useCallback(() => {
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.src = "";
      currentAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    stopMeter();
  }, [stopMeter]);

  function stopRecognition() {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.onresult = null;
      recognitionRef.current.onerror = null;
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }

  const startRecognition = useCallback(
    (mode: "listening" | "wake_armed") => {
      stopRecognition();
      setInterimText("");

      const w = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      };
      const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
      if (!SR) {
        setStatusNotice(
          "Web Speech API not supported in this browser. Try Chrome/Edge or type below, Boss."
        );
        setCoreState("idle");
        return;
      }

      const rec = new SR();
      rec.continuous = mode === "wake_armed";
      rec.interimResults = true;
      rec.lang = langRef.current || "en-IN";

      rec.onresult = (event) => {
        let interim = "";
        let finalText = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript || "";
          if (res.isFinal) finalText += `${text} `;
          else interim += `${text} `;
        }

        if (mode === "listening") {
          setInterimText(interim.trim());
          // Pulse core slightly with speech cadence
          if (interim.trim()) {
            setAudioLevel(0.45 + Math.random() * 0.35);
          }
          if (finalText.trim()) {
            setInterimText("");
            setAudioLevel(0);
            stopRecognition();
            void sendMessage(finalText.trim());
          }
        } else if (mode === "wake_armed") {
          const combined = (finalText || interim).trim();
          if (!combined) return;
          const wake = extractWakeCommand(combined);
          if (wake.matched && finalText.trim()) {
            playChime();
            if (wake.command.length >= 2) {
              stopRecognition();
              void sendMessage(wake.command);
            } else {
              // Switch into active single-utterance command capture
              setCoreState("listening");
              startRecognition("listening");
            }
          }
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          setStatusNotice("Microphone access denied. Enable mic permission in browser settings.");
          setWakeEnabled(false);
          setCoreState("idle");
          stopRecognition();
        }
      };

      rec.onend = () => {
        if (
          mode === "wake_armed" &&
          wakeEnabledRef.current &&
          coreStateRef.current === "wake_armed"
        ) {
          try {
            rec.start();
          } catch {
            // ignore restart race
          }
        } else if (
          mode === "listening" &&
          coreStateRef.current === "listening"
        ) {
          setInterimText("");
          setAudioLevel(0);
          if (wakeEnabledRef.current) {
            setCoreState("wake_armed");
            startRecognition("wake_armed");
          } else {
            setCoreState("idle");
          }
        }
      };

      try {
        rec.start();
        recognitionRef.current = rec;
        setCoreState(mode);
      } catch {
        setCoreState("idle");
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const resumeAfterSpeech = useCallback(() => {
    stopMeter();
    if (wakeEnabledRef.current) {
      setCoreState("wake_armed");
      startRecognition("wake_armed");
    } else {
      setCoreState("idle");
    }
  }, [startRecognition, stopMeter]);

  const speakWithBrowserFallback = useCallback(
    (text: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        resumeAfterSpeech();
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = langRef.current || "en-IN";
      utter.rate = 1.04;
      utter.pitch = 0.88;
      setCoreState("speaking");

      const pulseTimer = window.setInterval(() => {
        setAudioLevel(0.3 + Math.random() * 0.45);
      }, 110);

      utter.onend = () => {
        window.clearInterval(pulseTimer);
        resumeAfterSpeech();
      };
      utter.onerror = () => {
        window.clearInterval(pulseTimer);
        resumeAfterSpeech();
      };
      window.speechSynthesis.speak(utter);
    },
    [resumeAfterSpeech]
  );

  const speakText = useCallback(
    async (text: string) => {
      if (voiceMutedRef.current || !text.trim()) {
        resumeAfterSpeech();
        return;
      }

      stopRecognition();
      stopAudioOutput();
      setCoreState("speaking");

      try {
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });

        if (!res.ok || !res.body) {
          // Graceful fallback if ELEVENLABS_API_KEY is not configured yet
          const errData = await res.json().catch(() => ({}));
          if (errData?.error) {
            setStatusNotice(
              `Voice fallback active (${errData.error}). Add ELEVENLABS_API_KEY in .env.local for your custom voice.`
            );
          }
          speakWithBrowserFallback(text);
          return;
        }

        const audio = new Audio();
        currentAudioRef.current = audio;

        // Wire Web Audio analyser so UltronCore reacts dynamically to voice amplitude
        let audioCtx: AudioContext | null = null;
        try {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          if (AudioCtx) {
            audioCtx = new AudioCtx();
            const source = audioCtx.createMediaElementSource(audio);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 64;
            source.connect(analyser);
            analyser.connect(audioCtx.destination);
            const data = new Uint8Array(analyser.frequencyBinCount);
            const tick = () => {
              if (!currentAudioRef.current) return;
              analyser.getByteFrequencyData(data);
              let sum = 0;
              for (let i = 0; i < data.length; i++) sum += data[i];
              const avg = sum / data.length / 255;
              setAudioLevel(Math.min(1, avg * 2.1));
              meterRafRef.current = requestAnimationFrame(tick);
            };
            meterRafRef.current = requestAnimationFrame(tick);
          }
        } catch {
          // AudioContext optional; core has built-in speaking animation too
        }

        let objectUrlToRevoke: string | null = null;

        // Stream directly via MediaSource if supported (Chrome/Edge/Android) for low latency
        if (
          typeof MediaSource !== "undefined" &&
          MediaSource.isTypeSupported("audio/mpeg")
        ) {
          const mediaSource = new MediaSource();
          objectUrlToRevoke = URL.createObjectURL(mediaSource);
          audio.src = objectUrlToRevoke;

          mediaSource.addEventListener(
            "sourceopen",
            async () => {
              try {
                const sb = mediaSource.addSourceBuffer("audio/mpeg");
                const reader = res.body!.getReader();
                let started = false;

                while (true) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  if (value && value.byteLength > 0) {
                    await new Promise<void>((resolve) => {
                      if (!sb.updating) {
                        sb.addEventListener("updateend", () => resolve(), {
                          once: true,
                        });
                        sb.appendBuffer(value);
                      } else {
                        sb.addEventListener("updateend", () => resolve(), {
                          once: true,
                        });
                      }
                    });
                    if (!started) {
                      started = true;
                      void audio.play().catch(() => {});
                    }
                  }
                }
                if (mediaSource.readyState === "open") {
                  mediaSource.endOfStream();
                }
              } catch {
                // ignore stream abort
              }
            },
            { once: true }
          );
        } else {
          const blob = await res.blob();
          objectUrlToRevoke = URL.createObjectURL(blob);
          audio.src = objectUrlToRevoke;
          await audio.play();
        }

        const cleanup = () => {
          if (objectUrlToRevoke) {
            URL.revokeObjectURL(objectUrlToRevoke);
            objectUrlToRevoke = null;
          }
          if (audioCtx) {
            audioCtx.close().catch(() => {});
            audioCtx = null;
          }
          currentAudioRef.current = null;
          resumeAfterSpeech();
        };

        audio.onended = cleanup;
        audio.onerror = () => {
          cleanup();
        };
      } catch {
        speakWithBrowserFallback(text);
      }
    },
    [resumeAfterSpeech, speakWithBrowserFallback, stopAudioOutput]
  );

  const triggerMorningBrief = useCallback(async () => {
    stopRecognition();
    setCoreState("thinking");
    setStatusNotice(null);

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: "Run my pre-market Morning Brief.",
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);

    try {
      const watchlist = loadWatchlist();
      const timeZone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
      const res = await fetch("/api/morning-brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ watchlist, timeZone }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Morning Brief failed.");
      }

      const brief = data as MorningBriefData;
      const aiMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: brief.spokenSummary,
        timestamp: new Date().toISOString(),
        action: { type: "morning_brief", morningBrief: brief },
      };
      setMessages((prev) => [...prev, aiMsg]);
      await speakText(brief.spokenSummary);
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : "Failed to load Morning Brief.";
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `Boss, hit a snag pulling your Morning Brief: ${errMsg}`,
          timestamp: new Date().toISOString(),
        },
      ]);
      resumeAfterSpeech();
    }
  }, [resumeAfterSpeech, speakText]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;

      stopRecognition();
      setInputText("");
      setStatusNotice(null);

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        content: text,
        timestamp: new Date().toISOString(),
      };

      const nextHistory = [...messagesRef.current, userMsg];
      setMessages(nextHistory);
      setCoreState("thinking");

      try {
        const relevantMemories = selectRelevantMemories(
          text,
          memoriesRef.current,
          16
        );
        const timeZone =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            history: nextHistory.slice(-10).map((m) => ({
              role: m.role,
              content: m.content,
            })),
            memories: relevantMemories,
            timeZone,
            currentTimeIso: new Date().toISOString(),
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          newMemories?: Array<{
            category: MemoryItem["category"];
            fact: string;
            tags?: string[];
          }>;
          action?: ChatActionPayload;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(data.error || "Gemini chat error");
        }

        // Handle morning brief intent shortcut
        if (data.action?.type === "morning_brief") {
          await triggerMorningBrief();
          return;
        }

        let addedMemories: MemoryItem[] = [];
        if (data.newMemories && data.newMemories.length > 0) {
          const saved = upsertExtractedMemories(
            memoriesRef.current,
            data.newMemories,
            "auto"
          );
          setMemories(saved.all);
          addedMemories = saved.added;
        }

        const replyText = data.reply || "Understood, Boss.";
        const aiMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: replyText,
          timestamp: new Date().toISOString(),
          savedMemories: addedMemories.length > 0 ? addedMemories : undefined,
          action: data.action,
        };
        setMessages((prev) => [...prev, aiMsg]);
        await speakText(replyText);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to reach Ultron core.";
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content: `Boss, interference on the neural link: ${msg}`,
            timestamp: new Date().toISOString(),
          },
        ]);
        resumeAfterSpeech();
      }
    },
    [resumeAfterSpeech, speakText, triggerMorningBrief]
  );

  function handleMicTap() {
    if (coreState === "speaking") {
      stopAudioOutput();
      resumeAfterSpeech();
      return;
    }
    if (coreState === "listening") {
      stopRecognition();
      setInterimText("");
      if (wakeEnabled) {
        startRecognition("wake_armed");
      } else {
        setCoreState("idle");
      }
      return;
    }
    if (coreState === "thinking") return;
    playChime();
    startRecognition("listening");
  }

  function toggleWakeMode() {
    const next = !wakeEnabled;
    setWakeEnabled(next);
    if (next) {
      playChime();
      if (coreState === "idle") {
        startRecognition("wake_armed");
      }
    } else {
      if (coreState === "wake_armed") {
        stopRecognition();
        setCoreState("idle");
      }
    }
  }

  async function handleMeetingComplete(
    result: MeetingSummaryResult,
    rawTranscript: string
  ) {
    setMeetingOpen(false);
    const itemsToSave = [
      {
        category: "meeting" as const,
        fact: `${result.title}: ${result.summary}${
          result.actionItems.length > 0
            ? ` | Action items: ${result.actionItems.join("; ")}`
            : ""
        }`,
        tags: ["meeting", "summary"],
      },
      ...result.actionItems.slice(0, 4).map((task) => ({
        category: "task" as const,
        fact: `[${result.title}] ${task}`,
        tags: ["meeting", "action-item"],
      })),
    ];

    const saved = upsertExtractedMemories(
      memoriesRef.current,
      itemsToSave,
      "meeting"
    );
    setMemories(saved.all);

    const msg: ChatMessage = {
      id: `m-${Date.now()}`,
      role: "assistant",
      content: result.spokenSummary,
      timestamp: new Date().toISOString(),
      savedMemories: saved.added,
      action: {
        type: "meeting_summary",
        meetingSummary: {
          title: result.title,
          summary: result.summary,
          decisions: result.decisions,
          actionItems: result.actionItems,
        },
      },
    };

    setMessages((prev) => [
      ...prev,
      {
        id: `mu-${Date.now()}`,
        role: "user",
        content: `Summarize speaker meeting (${rawTranscript.split("\n").length} captured lines).`,
        timestamp: new Date().toISOString(),
      },
      msg,
    ]);

    await speakText(result.spokenSummary);
  }

  async function handleApproveReply(draft: DraftCommentReply) {
    const editedText = replyDraftEdits[draft.commentId] ?? draft.suggestedReply;
    setPostingReplyId(draft.commentId);
    try {
      const res = await fetch("/api/google/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reply",
          parentCommentId: draft.commentId,
          replyText: editedText,
          approved: true,
        }),
      });
      const data = await res.json();
      if (res.status === 403 && data.needsUpgrade === "youtube_write") {
        setYtUpgradeNeeded(true);
        setStatusNotice(
          "YouTube reply permission needed. Click Grant YouTube Reply Access on the draft card."
        );
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || "Failed to post reply.");
      }

      setMessages((prev) =>
        prev.map((m) => {
          if (m.action?.type !== "youtube_ideas" || !m.action.youtubeIdeas) {
            return m;
          }
          return {
            ...m,
            action: {
              ...m.action,
              youtubeIdeas: {
                ...m.action.youtubeIdeas,
                draftReplies: m.action.youtubeIdeas.draftReplies.map((r) =>
                  r.commentId === draft.commentId ? { ...r, posted: true } : r
                ),
              },
            },
          };
        })
      );
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : "Could not post comment reply."
      );
    } finally {
      setPostingReplyId(null);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-3 pb-6 pt-3 sm:px-5">
      {/* Missing key subtle notice */}
      {health && !health.geminiConfigured && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-[#ff3046]/50 bg-[#ff3046]/10 px-3.5 py-2 text-xs text-[#ff9aa6]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            <code>GEMINI_API_KEY</code> is missing in <code>.env.local</code>.
          </span>
        </div>
      )}

      {statusNotice && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[#00f0ff]/35 bg-[#00f0ff]/10 px-3.5 py-2 text-xs text-[#a3f7ff]">
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="font-mono text-[11px] uppercase text-white/70 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Centre Screen: Animated Core + Big Mic Button + Controls */}
      <section className="flex flex-col items-center justify-center py-2">
        <UltronCore
          state={meetingOpen ? "meeting" : coreState}
          audioLevel={audioLevel}
          onTap={handleMicTap}
        />

        {interimText && (
          <p className="mt-2 max-w-md text-center font-mono text-xs text-[#00f0ff]">
            &ldquo;{interimText}&rdquo;
          </p>
        )}

        {/* Big Mic Button */}
        <div className="mt-5 flex items-center gap-4">
          <button
            type="button"
            onClick={toggleWakeMode}
            className={`flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
              wakeEnabled
                ? "border-[#00f0ff]/70 bg-[#00f0ff]/15 text-[#00f0ff] shadow-[0_0_20px_rgba(0,240,255,0.22)]"
                : "border-white/15 bg-white/5 text-zinc-400 hover:border-white/30 hover:text-white"
            }`}
            title='Keep listening for "Hey Ultron"'
          >
            <Radio className="h-3.5 w-3.5" />
            <span>{wakeEnabled ? "Hey Ultron: ON" : "Hey Ultron"}</span>
          </button>

          <button
            type="button"
            onClick={handleMicTap}
            aria-label={
              coreState === "listening" ? "Stop listening" : "Talk to Ultron"
            }
            className={`relative flex h-20 w-20 items-center justify-center rounded-full border-2 transition-all duration-300 cursor-pointer ${
              coreState === "listening"
                ? "scale-105 border-white bg-[#ff3046] text-white shadow-[0_0_40px_rgba(255,48,70,0.85)]"
                : coreState === "speaking"
                  ? "border-[#00f0ff] bg-[#00f0ff]/20 text-[#00f0ff] shadow-[0_0_30px_rgba(0,240,255,0.45)]"
                  : "border-[#ff3046]/80 bg-gradient-to-b from-[#ff3046] to-[#b80d24] text-white shadow-[0_0_30px_rgba(255,48,70,0.5)] hover:scale-105"
            }`}
          >
            {coreState === "listening" && (
              <span className="absolute -inset-2 animate-ping rounded-full border border-[#ff3046]/60" />
            )}
            {coreState === "speaking" ? (
              <VolumeX className="h-8 w-8" />
            ) : coreState === "listening" ? (
              <MicOff className="h-8 w-8" />
            ) : (
              <Mic className="h-8 w-8" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !voiceMuted;
              setVoiceMuted(next);
              if (next) stopAudioOutput();
            }}
            className={`flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
              voiceMuted
                ? "border-amber-400/50 bg-amber-500/10 text-amber-300"
                : "border-white/15 bg-white/5 text-zinc-300 hover:border-white/30"
            }`}
            title="Mute / Unmute Ultron Voice"
          >
            {voiceMuted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[#ff3046]" />
            )}
            <span>{voiceMuted ? "Muted" : "Voice ON"}</span>
          </button>
        </div>

        {/* Action Strip: Morning Brief, Meeting Mode, Speech Language */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={triggerMorningBrief}
            disabled={coreState === "thinking"}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#00f0ff]/45 bg-[#00f0ff]/10 px-3.5 py-1.5 text-xs font-medium text-[#00f0ff] hover:bg-[#00f0ff]/20 disabled:opacity-50 cursor-pointer"
          >
            <Sun className="h-3.5 w-3.5" />
            Morning Brief
          </button>

          <button
            type="button"
            onClick={() => {
              stopRecognition();
              setMeetingOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#ff3046]/50 bg-[#ff3046]/12 px-3.5 py-1.5 text-xs font-medium text-[#ff7b8a] hover:bg-[#ff3046]/20 cursor-pointer"
          >
            <Users className="h-3.5 w-3.5" />
            Meeting Mode
          </button>

          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            aria-label="Speech recognition language"
            className="rounded-full border border-white/15 bg-black/80 px-3 py-1.5 font-mono text-[11px] text-zinc-300 focus:border-[#00f0ff]/60 focus:outline-none"
          >
            <option value="en-IN">English + Hinglish (en-IN)</option>
            <option value="en-US">English (en-US)</option>
            <option value="hi-IN">Hindi / Hinglish (hi-IN)</option>
          </select>
        </div>
      </section>

      {/* Text Command Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(inputText);
        }}
        className="mt-3 flex items-center gap-2 rounded-2xl border border-white/15 bg-black/70 p-2 backdrop-blur-md focus-within:border-[#ff3046]/60"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder='Command Ultron (e.g. "meeting kal 4 baje set karo", "YouTube ideas do")...'
          className="flex-1 bg-transparent px-2.5 py-1.5 text-sm text-white placeholder-zinc-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!inputText.trim() || coreState === "thinking"}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#ff3046] px-4 py-2 text-xs font-semibold text-white hover:bg-[#ff475b] disabled:opacity-40 cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>

      {/* Chat History Below */}
      <section className="mt-4 flex-1 rounded-3xl border border-white/10 bg-black/55 p-3 sm:p-4 backdrop-blur-md">
        <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">
            Transmission Log // {memories.length} Memories Loaded
          </span>
          {messages.length > 1 && (
            <button
              type="button"
              onClick={() => {
                const reset: ChatMessage[] = [
                  {
                    id: `reset-${Date.now()}`,
                    role: "assistant",
                    content: "Log cleared, Boss. Memory banks remain intact.",
                    timestamp: new Date().toISOString(),
                  },
                ];
                setMessages(reset);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-[#ff3046] cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>

        <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "border border-[#00f0ff]/30 bg-[#00f0ff]/10 text-zinc-100"
                    : "border border-[#ff3046]/25 bg-white/[0.04] text-zinc-100"
                }`}
              >
                <div className="mb-1 flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  <span
                    className={
                      msg.role === "user" ? "text-[#00f0ff]" : "text-[#ff3046]"
                    }
                  >
                    {msg.role === "user" ? "Boss" : "ULTRON"}
                  </span>
                  <span>
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                <p className="whitespace-pre-wrap">{msg.content}</p>

                {/* Auto-saved memories indicator */}
                {msg.savedMemories && msg.savedMemories.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {msg.savedMemories.map((mem) => (
                      <span
                        key={mem.id}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-300"
                      >
                        <Brain className="h-3 w-3" />
                        Remembered: {mem.fact}
                      </span>
                    ))}
                  </div>
                )}

                {/* Calendar Created Card */}
                {msg.action?.type === "calendar_created" &&
                  msg.action.calendarEvent && (
                    <div className="mt-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs">
                      <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                        <Calendar className="h-3.5 w-3.5" />
                        Event Locked on Google Calendar
                      </div>
                      <div className="mt-1 text-white">
                        {msg.action.calendarEvent.summary}
                      </div>
                      <div className="font-mono text-[11px] text-zinc-300">
                        {new Date(
                          msg.action.calendarEvent.start
                        ).toLocaleString()}
                      </div>
                    </div>
                  )}

                {/* Calendar Write Scope Upgrade Card */}
                {msg.action?.type === "calendar_upgrade_required" && (
                  <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-xs">
                    <p className="text-amber-200">
                      Read-only Google scopes are active. Grant Calendar write
                      permission to create:{" "}
                      <strong>
                        {msg.action.pendingCalendarDraft?.summary}
                      </strong>
                    </p>
                    <a
                      href="/api/auth/google?mode=calendar_write&returnTo=/"
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#ff3046] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#ff465b]"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      Grant Calendar Write Access
                    </a>
                  </div>
                )}

                {/* Calendar List Card */}
                {msg.action?.type === "calendar_list" &&
                  msg.action.calendarEvents && (
                    <div className="mt-3 space-y-1.5 rounded-xl border border-white/10 bg-black/50 p-3 text-xs">
                      {msg.action.calendarEvents.length === 0 ? (
                        <span className="text-zinc-400">
                          No meetings today.
                        </span>
                      ) : (
                        msg.action.calendarEvents.map((ev) => (
                          <div
                            key={ev.id}
                            className="flex items-center justify-between gap-3"
                          >
                            <span className="text-white">{ev.summary}</span>
                            <span className="font-mono text-[11px] text-[#00f0ff]">
                              {ev.start.includes("T")
                                ? new Date(ev.start).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })
                                : "All day"}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                {/* YouTube Overview */}
                {msg.action?.type === "youtube_overview" &&
                  msg.action.youtubeStats && (
                    <div className="mt-3 rounded-xl border border-[#ff3046]/30 bg-black/60 p-3 text-xs">
                      <div className="flex items-center gap-1.5 font-semibold text-[#ff7b8a]">
                        <Video className="h-4 w-4" />
                        {msg.action.youtubeStats.title}
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 font-mono">
                        <div>
                          <div className="text-sm font-bold text-white">
                            {Number(
                              msg.action.youtubeStats.subscriberCount
                            ).toLocaleString()}
                          </div>
                          <div className="text-[10px] text-zinc-400">Subs</div>
                        </div>
                        <div>
                          <div className="text-sm font-bold text-white">
                            {Number(
                              msg.action.youtubeStats.viewCount
                            ).toLocaleString()}
                          </div>
                          <div className="text-[10px] text-zinc-400">Views</div>
                        </div>
                        <div>
                          <div className="text-sm font-bold text-white">
                            {msg.action.youtubeStats.videoCount}
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            Videos
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                {/* YouTube Ideas & Approval-Gated Draft Replies */}
                {msg.action?.type === "youtube_ideas" &&
                  msg.action.youtubeIdeas && (
                    <div className="mt-3 space-y-3 rounded-xl border border-white/10 bg-black/60 p-3 text-xs">
                      <div>
                        <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[#00f0ff]">
                          <Sparkles className="h-3.5 w-3.5" />
                          Suggested Video Ideas &amp; Titles
                        </div>
                        <ul className="mt-2 space-y-2">
                          {msg.action.youtubeIdeas.ideas.map((idea, idx) => (
                            <li
                              key={idx}
                              className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5"
                            >
                              <div className="font-semibold text-white">
                                {idea.title}
                              </div>
                              <div className="mt-0.5 text-zinc-400">
                                Hook: {idea.hook}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {msg.action.youtubeIdeas.draftReplies.length > 0 && (
                        <div>
                          <div className="font-mono text-[11px] uppercase tracking-wider text-[#ff7b8a]">
                            Draft Comment Replies (Approval Required)
                          </div>
                          <div className="mt-2 space-y-2">
                            {msg.action.youtubeIdeas.draftReplies.map((d) => (
                              <div
                                key={d.commentId}
                                className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5"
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
                                    replyDraftEdits[d.commentId] ??
                                    d.suggestedReply
                                  }
                                  onChange={(e) =>
                                    setReplyDraftEdits((prev) => ({
                                      ...prev,
                                      [d.commentId]: e.target.value,
                                    }))
                                  }
                                  className="mt-2 w-full rounded-lg border border-white/15 bg-black/70 p-2 text-xs text-white focus:border-[#00f0ff]/60 focus:outline-none"
                                />
                                <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                                  {ytUpgradeNeeded && !d.posted && (
                                    <a
                                      href="/api/auth/google?mode=youtube_write&returnTo=/"
                                      className="rounded-full border border-[#00f0ff]/45 bg-[#00f0ff]/10 px-3 py-1 text-[11px] font-medium text-[#00f0ff] hover:bg-[#00f0ff]/20"
                                    >
                                      Grant YouTube Reply Access
                                    </a>
                                  )}
                                  {d.posted ? (
                                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-400">
                                      <Check className="h-3.5 w-3.5" />
                                      Approved &amp; Posted
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={postingReplyId === d.commentId}
                                      onClick={() => handleApproveReply(d)}
                                      className="rounded-full bg-[#ff3046] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#ff485c] disabled:opacity-50 cursor-pointer"
                                    >
                                      {postingReplyId === d.commentId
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

                {/* Morning Brief Card */}
                {msg.action?.type === "morning_brief" &&
                  msg.action.morningBrief && (
                    <MorningBriefCard brief={msg.action.morningBrief} />
                  )}

                {/* Meeting Summary Card */}
                {msg.action?.type === "meeting_summary" &&
                  msg.action.meetingSummary && (
                    <div className="mt-3 rounded-xl border border-[#ff3046]/35 bg-black/65 p-3 text-xs">
                      <div className="font-display text-xs tracking-wider text-[#ff7b8a]">
                        {msg.action.meetingSummary.title}
                      </div>
                      <p className="mt-1.5 text-zinc-200">
                        {msg.action.meetingSummary.summary}
                      </p>
                      {msg.action.meetingSummary.decisions.length > 0 && (
                        <div className="mt-2">
                          <div className="font-mono text-[10px] uppercase text-[#00f0ff]">
                            Decisions
                          </div>
                          <ul className="mt-1 list-disc pl-4 text-zinc-300">
                            {msg.action.meetingSummary.decisions.map((d, i) => (
                              <li key={i}>{d}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {msg.action.meetingSummary.actionItems.length > 0 && (
                        <div className="mt-2">
                          <div className="font-mono text-[10px] uppercase text-[#ff7b8a]">
                            Action Items
                          </div>
                          <ul className="mt-1 list-disc pl-4 text-zinc-200">
                            {msg.action.meetingSummary.actionItems.map(
                              (a, i) => (
                                <li key={i}>{a}</li>
                              )
                            )}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
              </div>
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>
      </section>

      <MeetingModal
        open={meetingOpen}
        lang={lang}
        onClose={() => {
          setMeetingOpen(false);
          if (wakeEnabled) startRecognition("wake_armed");
          else setCoreState("idle");
        }}
        onComplete={handleMeetingComplete}
      />
    </main>
  );
}
