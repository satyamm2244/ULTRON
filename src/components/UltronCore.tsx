"use client";

import { useEffect, useRef } from "react";

export type CoreState =
  | "idle"
  | "wake_armed"
  | "listening"
  | "thinking"
  | "speaking"
  | "meeting";

interface UltronCoreProps {
  state: CoreState;
  audioLevel: number; // 0..1
  onTap?: () => void;
}

export function UltronCore({ state, audioLevel, onTap }: UltronCoreProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<CoreState>(state);
  const levelRef = useRef<number>(audioLevel);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    levelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    let smoothLevel = 0;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = 280;
      if (canvas.width !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const current = stateRef.current;
      const targetLevel = levelRef.current;

      // Smooth audio level + organic idle/thinking oscillation
      smoothLevel += (targetLevel - smoothLevel) * 0.22;
      phase +=
        current === "thinking"
          ? 0.08
          : current === "speaking"
            ? 0.06
            : current === "listening" || current === "meeting"
              ? 0.045
              : 0.018;

      const syntheticPulse =
        current === "speaking"
          ? 0.35 + Math.abs(Math.sin(phase * 2.1)) * 0.35
          : current === "listening" || current === "meeting"
            ? 0.2 + Math.abs(Math.sin(phase * 1.4)) * 0.2
            : current === "thinking"
              ? 0.25 + Math.sin(phase * 3) * 0.12
              : 0.06 + Math.sin(phase) * 0.04;

      const energy = Math.max(smoothLevel, syntheticPulse);

      // Outer cyan telemetry halo
      const cyanRadius = 112 + energy * 14;
      ctx.beginPath();
      ctx.arc(cx, cy, cyanRadius, 0, Math.PI * 2);
      ctx.strokeStyle =
        current === "wake_armed"
          ? "rgba(0, 240, 255, 0.55)"
          : "rgba(0, 240, 255, 0.24)";
      ctx.lineWidth = current === "wake_armed" ? 2 : 1.25;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -phase * 28;
      ctx.stroke();
      ctx.setLineDash([]);

      // Reactive radial waveform ring
      const points = 64;
      const baseR = 76 + energy * 10;
      ctx.beginPath();
      for (let i = 0; i <= points; i++) {
        const angle = (i / points) * Math.PI * 2;
        const wave =
          Math.sin(angle * 6 + phase * 3) * (3 + energy * 14) +
          Math.cos(angle * 10 - phase * 2) * (1.5 + energy * 7);
        const r = baseR + wave;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle =
        current === "thinking"
          ? "rgba(0, 240, 255, 0.85)"
          : "rgba(255, 48, 70, 0.85)";
      ctx.lineWidth = 2.2;
      ctx.shadowColor = current === "thinking" ? "#00f0ff" : "#ff3046";
      ctx.shadowBlur = 18 + energy * 16;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Crimson core plasma sphere
      const coreRadius = 52 + energy * 16;
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, coreRadius * 1.45);
      grad.addColorStop(0, "#fff5f7");
      grad.addColorStop(0.24, "#ff5c70");
      grad.addColorStop(0.55, "rgba(255, 48, 70, 0.72)");
      grad.addColorStop(0.82, "rgba(255, 48, 70, 0.16)");
      grad.addColorStop(1, "rgba(255, 48, 70, 0)");

      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius * 1.45, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      // Inner crisp geometric iris
      ctx.beginPath();
      ctx.arc(cx, cy, 26 + energy * 6, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Rotating cyan neural arcs
      for (let a = 0; a < 3; a++) {
        const start = phase * (a % 2 === 0 ? 1.4 : -1.1) + (a * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 94 + a * 5, start, start + 0.65);
        ctx.strokeStyle =
          a === 1 ? "rgba(255, 48, 70, 0.65)" : "rgba(0, 240, 255, 0.55)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const stateLabel: Record<CoreState, string> = {
    idle: "STANDBY // READY",
    wake_armed: 'WAKE ARMED // SAY "HEY ULTRON"',
    listening: "LISTENING // VOICE CAPTURE",
    thinking: "PROCESSING // GEMINI 2.5 FLASH",
    speaking: "TRANSMITTING // ELEVENLABS VOICE",
    meeting: "MEETING MODE // LIVE SPEAKER CAPTURE",
  };

  const badgeAccent =
    state === "wake_armed" || state === "thinking"
      ? "border-[#00f0ff]/45 bg-[#00f0ff]/10 text-[#00f0ff]"
      : state === "listening" || state === "speaking" || state === "meeting"
        ? "border-[#ff3046]/60 bg-[#ff3046]/15 text-[#ff6b7c]"
        : "border-white/15 bg-white/5 text-zinc-400";

  return (
    <div className="flex flex-col items-center select-none">
      <button
        type="button"
        onClick={onTap}
        aria-label="Ultron Neural Core"
        className="relative flex h-[250px] w-[250px] sm:h-[280px] sm:w-[280px] items-center justify-center rounded-full cursor-pointer focus:outline-none group"
      >
        <div
          className={`pointer-events-none absolute inset-4 rounded-full transition-opacity duration-500 ${
            state === "speaking" || state === "listening" || state === "meeting"
              ? "opacity-100 bg-[#ff3046]/15 blur-2xl"
              : state === "wake_armed"
                ? "opacity-80 bg-[#00f0ff]/10 blur-2xl"
                : "opacity-40 bg-[#ff3046]/10 blur-2xl group-hover:opacity-75"
          }`}
        />
        <canvas
          ref={canvasRef}
          className="h-[250px] w-[250px] sm:h-[280px] sm:w-[280px]"
        />
      </button>

      <div
        className={`mt-1 inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-mono text-[11px] tracking-[0.18em] transition-colors ${badgeAccent}`}
      >
        <span
          className={`h-2 w-2 rounded-full ${
            state === "idle"
              ? "bg-zinc-500"
              : state === "wake_armed" || state === "thinking"
                ? "animate-pulse bg-[#00f0ff]"
                : "animate-ping bg-[#ff3046]"
          }`}
        />
        <span>{stateLabel[state]}</span>
      </div>
    </div>
  );
}
