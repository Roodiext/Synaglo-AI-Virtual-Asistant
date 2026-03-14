"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import ChatUI from "@/components/ChatUI";

// Dynamic import for Avatar to avoid SSR issues with Three.js
const Avatar = dynamic(() => import("@/components/Avatar"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-indigo-500/20 flex items-center justify-center shimmer-loading">
          <svg
            className="w-8 h-8 text-indigo-400 animate-spin"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
        </div>
        <p className="text-sm text-slate-500">Loading 3D Avatar...</p>
      </div>
    </div>
  ),
});

export default function Home() {
  const [isSpeaking, setIsSpeaking] = useState(false);

  return (
    <main className="h-screen w-screen flex overflow-hidden relative bg-[#07090f] bg-[url('/Backgrounds/office.jpg')] bg-cover bg-center bg-no-repeat">
      {/* Background gradient effects - Larger, softer, and animated */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        {/* Dark overlay — semi-transparent so the office shows through */}
        <div className="absolute inset-0 bg-[#07090f]/50" />
        
        <div
          className="absolute -top-[20%] -left-[10%] w-[60vw] h-[60vw] rounded-full opacity-25 mix-blend-screen animate-pulse"
          style={{
            background: "radial-gradient(circle, rgba(99,102,241,0.3) 0%, transparent 60%)",
            animationDuration: "8s"
          }}
        />
        <div
          className="absolute -bottom-[20%] -right-[10%] w-[50vw] h-[50vw] rounded-full opacity-20 mix-blend-screen animate-pulse"
          style={{
            background: "radial-gradient(circle, rgba(139,92,246,0.25) 0%, transparent 60%)",
            animationDuration: "12s"
          }}
        />
        
        {/* vignette to the edges */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,#07090f_100%)] opacity-60" />
      </div>

      {/* Left Panel — 3D Avatar */}
      <section className="hidden md:flex flex-1 items-center justify-center relative">
        {/* Brand watermark */}
        <div className="absolute top-8 left-8 z-10">
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
            Synaglo
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 to-violet-400"> AI</span>
          </h1>
          <p className="text-xs text-slate-500/80 mt-1 tracking-[0.2em] font-medium uppercase">
            Enterprise Assistant
          </p>
        </div>

        <Avatar isSpeaking={isSpeaking} />
      </section>

      {/* Glowing Divider */}
      <div className="hidden md:block w-px relative z-10">
        <div className="absolute inset-y-0 left-0 w-px bg-gradient-to-b from-transparent via-indigo-500/30 to-transparent" />
        <div className="absolute inset-y-1/3 left-0 w-[1px] bg-indigo-400/50 blur-[2px] h-1/3" />
      </div>

      {/* Right Panel — Chat Space */}
      <section className="w-full md:w-[460px] lg:w-[500px] flex flex-col relative z-20 bg-white/5 backdrop-blur-lg border-l border-white/15">
        {/* Mobile header (avatar hidden on mobile) */}
        <div className="md:hidden flex items-center gap-3 px-5 py-3 border-b border-indigo-500/10">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/20 flex items-center justify-center">
            <span className="text-indigo-400 font-bold text-sm">S</span>
          </div>
          <div>
            <h1 className="text-sm font-semibold text-white">
              Synaglo <span className="text-indigo-400">AI</span>
            </h1>
            <p className="text-[10px] text-slate-500">Virtual Assistant</p>
          </div>
        </div>

        <ChatUI onSpeakingChange={setIsSpeaking} />
      </section>
    </main>
  );
}
