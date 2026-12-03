"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Brain, Cpu, Download, Globe } from "lucide-react";
import type { GoogleConnectionStatus } from "@/lib/types";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function Navbar() {
  const pathname = usePathname();
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [googleStatus, setGoogleStatus] =
    useState<GoogleConnectionStatus | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);

    fetch("/api/auth/google/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setGoogleStatus(data as GoogleConnectionStatus);
      })
      .catch(() => {});

    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, [pathname]);

  async function handleInstall() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstallPrompt(null);
    }
  }

  const navItems = [
    { href: "/", label: "Core", icon: Cpu },
    { href: "/memory", label: "Memory", icon: Brain },
    { href: "/workspace", label: "Google Hub", icon: Globe },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#030306]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-3 py-2.5 sm:px-5">
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#ff3046] opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-[#ff3046] shadow-[0_0_12px_#ff3046]" />
          </span>
          <span className="font-display text-sm sm:text-base font-bold tracking-[0.22em] text-white group-hover:text-[#ff3046] transition-colors">
            ULTRON
          </span>
          <span className="hidden sm:inline-block rounded border border-[#00f0ff]/30 bg-[#00f0ff]/10 px-1.5 py-0.5 font-mono text-[10px] tracking-widest text-[#00f0ff]">
            v2.5
          </span>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs sm:text-sm font-medium transition-all ${
                  active
                    ? "border border-[#ff3046]/60 bg-[#ff3046]/15 text-white shadow-[0_0_16px_rgba(255,48,70,0.28)]"
                    : "border border-transparent text-zinc-400 hover:border-white/10 hover:bg-white/5 hover:text-zinc-100"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${
                    active ? "text-[#ff3046]" : "text-zinc-400"
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {installPrompt && (
            <button
              onClick={handleInstall}
              className="flex items-center gap-1.5 rounded-full border border-[#00f0ff]/45 bg-[#00f0ff]/10 px-2.5 py-1 text-xs font-medium text-[#00f0ff] hover:bg-[#00f0ff]/20 transition-colors cursor-pointer"
              title="Install ULTRON PWA"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Install App</span>
            </button>
          )}
          <Link
            href="/workspace"
            className={`hidden sm:flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors ${
              googleStatus?.connected
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-white/10 bg-white/5 text-zinc-400 hover:border-[#00f0ff]/40"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                googleStatus?.connected ? "bg-emerald-400" : "bg-zinc-500"
              }`}
            />
            {googleStatus?.connected ? "Google Linked" : "Link Google"}
          </Link>
        </div>
      </div>
    </header>
  );
}
