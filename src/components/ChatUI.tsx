"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Send, Mic, MicOff, Volume2, VolumeX, Bot, User, Globe, Sparkles, Cpu, ChevronDown } from "lucide-react";
import { speak } from "@/lib/speak";

type Language = "en" | "id";
type AIModel = "gemini" | "ollama";

interface Message {
    id: string;
    role: "user" | "assistant";
    content: string;
    timestamp: Date;
}

interface ChatUIProps {
    onSpeakingChange?: (isSpeaking: boolean) => void;
}

const WELCOME_MESSAGES: Record<Language, string> = {
    en: "Hello! I'm Synaglo AI, your virtual corporate assistant. How can I help you today?",
    id: "Halo! Saya Synaglo AI, asisten virtual perusahaan Anda. Ada yang bisa saya bantu hari ini?",
};

const PLACEHOLDERS: Record<Language, { typing: string; listening: string }> = {
    en: { typing: "Type your message...", listening: "Listening..." },
    id: { typing: "Ketik pesan Anda...", listening: "Mendengarkan..." },
};

const ERROR_MESSAGES: Record<Language, string> = {
    en: "I'm sorry, I couldn't connect to the AI service. Please try again.",
    id: "Maaf, saya tidak bisa terhubung ke layanan AI. Silakan coba lagi.",
};

const MODEL_INFO: Record<AIModel, { label: string; icon: "sparkles" | "cpu"; description: string }> = {
    gemini: { label: "Gemini Flash", icon: "sparkles", description: "Cloud AI" },
    ollama: { label: "Ollama Qwen", icon: "cpu", description: "Local AI" },
};

export default function ChatUI({ onSpeakingChange }: ChatUIProps) {
    const [language, setLanguage] = useState<Language>("en");
    const [messages, setMessages] = useState<Message[]>([]);
    const [model, setModel] = useState<AIModel>("gemini");
    const [showModelMenu, setShowModelMenu] = useState(false);

    // Initialize welcome message on client only to avoid hydration mismatch
    useEffect(() => {
        setMessages([
            {
                id: "welcome",
                role: "assistant",
                content: WELCOME_MESSAGES[language],
                timestamp: new Date(),
            },
        ]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Update welcome message when language changes
    const toggleLanguage = useCallback(() => {
        setLanguage((prev) => {
            const next = prev === "en" ? "id" : "en";
            setMessages([
                {
                    id: "welcome",
                    role: "assistant",
                    content: WELCOME_MESSAGES[next],
                    timestamp: new Date(),
                },
            ]);
            return next;
        });
    }, []);

    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [isListening, setIsListening] = useState(false);
    const [ttsEnabled, setTtsEnabled] = useState(true);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const recognitionRef = useRef<SpeechRecognition | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const modelMenuRef = useRef<HTMLDivElement>(null);

    // Auto-scroll to bottom
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages]);

    // Close model menu on outside click
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
                setShowModelMenu(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    // Speak text aloud via ElevenLabs
    const speakText = useCallback(
        (text: string) => {
            if (!ttsEnabled) return;
            speak(text, onSpeakingChange);
        },
        [ttsEnabled, onSpeakingChange]
    );

    // Send message to API
    const sendMessage = useCallback(
        async (text?: string) => {
            const messageText = (text || input).trim();
            if (!messageText || isLoading) return;

            const userMessage: Message = {
                id: Date.now().toString(),
                role: "user",
                content: messageText,
                timestamp: new Date(),
            };

            setMessages((prev) => [...prev, userMessage]);
            setInput("");
            setIsLoading(true);

            try {
                const chatHistory = messages
                    .filter(msg => msg.id !== "welcome")
                    .map(msg => ({
                        role: msg.role,
                        content: msg.content
                    }));
                chatHistory.push({ role: "user", content: messageText });

                const response = await fetch("/api/chat", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ messages: chatHistory, model, language }),
                });

                if (!response.ok) {
                    const contentType = response.headers.get("content-type");
                    if (contentType && contentType.includes("application/json")) {
                        const data = await response.json();
                        throw new Error(data.reply || "API Error");
                    }
                    throw new Error("Network response was not ok");
                }

                const data = await response.json();
                const fullReply = data.text || data.reply || "";

                setMessages((prev) => [
                    ...prev,
                    {
                        id: (Date.now() + 1).toString(),
                        role: "assistant",
                        content: fullReply,
                        timestamp: new Date(),
                    },
                ]);

                let sentenceBuffer = fullReply;
                const sentenceRegex = /([\s\S]*?[.!?])(?:\s+|$)([\s\S]*)/;
                let match;
                while ((match = sentenceBuffer.match(sentenceRegex))) {
                    const completeSentence = match[1].trim();
                    if (completeSentence) {
                        speakText(completeSentence);
                    }
                    sentenceBuffer = match[2];
                }

                if (sentenceBuffer.trim()) {
                    speakText(sentenceBuffer.trim());
                }
            } catch (err) {
                const errorMessage: Message = {
                    id: (Date.now() + 1).toString(),
                    role: "assistant",
                    content: err instanceof Error && err.message !== "Network response was not ok"
                        ? err.message
                        : ERROR_MESSAGES[language],
                    timestamp: new Date(),
                };
                setMessages((prev) => [...prev, errorMessage]);
            } finally {
                setIsLoading(false);
            }
        },
        [input, isLoading, speakText, language, messages, model]
    );

    // Speech-to-text
    const toggleListening = useCallback(() => {
        if (typeof window === "undefined") return;

        const SpeechRecognition =
            window.SpeechRecognition || window.webkitSpeechRecognition;

        if (!SpeechRecognition) {
            alert(language === "id"
                ? "Pengenalan suara tidak didukung oleh browser Anda."
                : "Speech recognition is not supported by your browser.");
            return;
        }

        if (isListening) {
            recognitionRef.current?.stop();
            setIsListening(false);
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = language === "id" ? "id-ID" : "en-US";

        recognition.onresult = (event: SpeechRecognitionEvent) => {
            const transcript = event.results[0][0].transcript;
            setInput(transcript);
            setIsListening(false);
            setTimeout(() => sendMessage(transcript), 200);
        };

        recognition.onerror = () => {
            setIsListening(false);
        };

        recognition.onend = () => {
            setIsListening(false);
        };

        recognitionRef.current = recognition;
        recognition.start();
        setIsListening(true);
    }, [isListening, sendMessage, language]);

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    };

    const currentModelInfo = MODEL_INFO[model];

    return (
        <div className="flex flex-col h-full relative ">
            {/* ═══════════════════════════════════════════ 
                HEADER — Spacious, breathable, structured
            ═══════════════════════════════════════════ */}
            <div className="flex-shrink-0 z-20" style={{ padding: "15px 14px", marginBottom: "12px" }}>
                {/* Top row: Brand + Action buttons */}
                <div className="flex items-center justify-between mb-15">
                    {/* Brand identity */}
                    <div className="flex items-center gap-3.5">
                        <div className="relative">
                            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
                                <Bot size={22} className="text-white" />
                            </div>
                            {/* Online indicator */}
                            <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#0a0d15]/50 shadow-sm shadow-emerald-400/40" />
                        </div>
                        <div>
                            <h2 className="text-lg font-bold text-white leading-tight mb-0.5">Synaglo AI</h2>
                            <p className="text-[11px] text-white/40 font-medium tracking-wide">Enterprise Assistant</p>
                        </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-2">
                        {/* Language toggle */}
                        <button
                            onClick={toggleLanguage}
                            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] transition-all duration-200 group"
                            title={language === "en" ? "Switch to Indonesian" : "Ganti ke Bahasa Inggris"}
                        >
                            <Globe size={14} className="text-white/50 group-hover:text-indigo-300 transition-colors" />
                            <span className="text-[11px] font-semibold text-white/60 group-hover:text-white/90 uppercase tracking-wider transition-colors">{language}</span>
                        </button>

                        {/* TTS toggle */}
                        <button
                            onClick={() => setTtsEnabled(!ttsEnabled)}
                            className={`p-2.5 rounded-xl border transition-all duration-200 ${
                                ttsEnabled
                                ? "bg-indigo-500/15 border-indigo-500/25 hover:bg-indigo-500/25 text-indigo-400"
                                : "bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.1] text-white/35"
                            }`}
                            title={ttsEnabled
                                ? (language === "id" ? "Matikan suara" : "Mute voice")
                                : (language === "id" ? "Nyalakan suara" : "Unmute voice")}
                        >
                            {ttsEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
                        </button>
                    </div>
                </div>

                {/* ── Model Selector — pill toggle row ── */}
                <div className="mt-21 h-full flex items-center gap-3.5">
                    {(["gemini", "ollama"] as AIModel[]).map((m) => {
                        const info = MODEL_INFO[m];
                        const isActive = model === m;
                        return (
                            <button
                                key={m}
                                onClick={() => setModel(m)}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all duration-200 border ${
                                    isActive
                                        ? "bg-indigo-500/20 border-indigo-500/35 text-indigo-300 shadow-sm shadow-indigo-500/10"
                                        : "bg-white/[0.04] border-white/[0.07] text-white/35 hover:text-white/55 hover:bg-white/[0.07] hover:border-white/[0.12]"
                                }`}
                            >
                                {info.icon === "sparkles" ? <Sparkles size={13} /> : <Cpu size={13} />}
                                <span>{info.label}</span>
                                {isActive && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse ml-0.5" />
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Subtle separator */}
            <div className="mx-6 h-px bg-gradient-to-r from-transparent via-white/[0.08] to-transparent" />

            {/* ═══════════════════════════════════════════
                MESSAGES AREA — Spacious, readable
            ═══════════════════════════════════════════ */}
            <div className="flex-1 overflow-y-auto scroll-smooth" style={{ padding: "16px 24px" }}>
                <div className="flex flex-col" style={{ gap: "14px" }}>
                    {messages.map((msg, index) => (
                        <div
                            key={msg.id}
                            className={`flex animate-fade-in-up ${msg.role === "user" ? "flex-row-reverse" : ""}`}
                            style={{ gap: "10px", animationDelay: `${index * 0.04}s` }}
                        >
                            {/* Avatar icon */}
                            <div
                                className={`flex-shrink-0 w-9 h-9 rounded-xl flex items-center justify-center mt-1 ${
                                    msg.role === "assistant"
                                        ? "bg-gradient-to-br from-indigo-500/20 to-violet-500/20 border border-indigo-500/15"
                                        : "bg-gradient-to-br from-indigo-500 to-violet-600 shadow-md shadow-indigo-500/20"
                                }`}
                            >
                                {msg.role === "assistant" ? (
                                    <Bot size={15} className="text-indigo-400" />
                                ) : (
                                    <User size={14} className="text-white" />
                                )}
                            </div>

                            {/* Content bubble + timestamp */}
                            <div className={`max-w-[70%] ${msg.role === "user" ? "text-right" : ""}`}>
                                <div
                                    className={`inline-block text-[14px] leading-relaxed ${
                                        msg.role === "assistant"
                                            ? "bg-white/[0.07] text-white/90 border border-white/[0.08] rounded-2xl rounded-tl-md backdrop-blur-sm"
                                            : "bg-gradient-to-br from-indigo-500 to-violet-600 text-white rounded-2xl rounded-tr-md"
                                    }`}
                                    style={{
                                        padding: "12px 16px",
                                        boxShadow: msg.role === "assistant"
                                            ? "0 2px 10px rgba(0,0,0,0.15)"
                                            : "0 2px 12px rgba(79,70,229,0.3)",
                                    }}
                                >
                                    {msg.content}
                                </div>
                                <p className={`text-[10px] mt-2 px-1 font-medium ${
                                    msg.role === "assistant" ? "text-white/25" : "text-white/25 text-right"
                                }`}>
                                    {msg.timestamp.toLocaleTimeString("en-US", {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                        hour12: false,
                                    })}
                                </p>
                            </div>
                        </div>
                    ))}

                    {/* Thinking indicator */}
                    {isLoading && (
                        <div className="flex animate-fade-in-up" style={{ gap: "10px" }}>
                            <div className="flex-shrink-0 w-9 h-9 rounded-xl flex items-center justify-center bg-gradient-to-br from-indigo-500/20 to-violet-500/20 border border-indigo-500/15 mt-1">
                                <Bot size={15} className="text-indigo-400" />
                            </div>
                            <div>
                                <div
                                    className="bg-white/[0.07] border border-white/[0.08] rounded-2xl rounded-tl-md backdrop-blur-sm"
                                    style={{ padding: "14px 20px", boxShadow: "0 2px 10px rgba(0,0,0,0.15)" }}
                                >
                                    <div className="flex items-center gap-2">
                                        <div className="w-2 h-2 rounded-full bg-indigo-400/60 animate-bounce" style={{ animationDelay: "0ms" }} />
                                        <div className="w-2 h-2 rounded-full bg-indigo-400/60 animate-bounce" style={{ animationDelay: "150ms" }} />
                                        <div className="w-2 h-2 rounded-full bg-indigo-400/60 animate-bounce" style={{ animationDelay: "300ms" }} />
                                    </div>
                                </div>
                                <p className="text-[10px] mt-2 px-1 text-white/25 font-medium">
                                    Synaglo is thinking...
                                </p>
                            </div>
                        </div>
                    )}

                    <div ref={messagesEndRef} className="h-1" />
                </div>
            </div>

            {/* ═══════════════════════════════════════════
                INPUT AREA — Floating, spacious, comfortable
            ═══════════════════════════════════════════ */}
            <div className="flex-shrink-0 z-20" style={{ padding: "12px 24px 20px 24px" }}>
                {/* Active model indicator */}
                <div className="flex items-center gap-1.5 mb-3 ml-1">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-[10px] text-white/30 font-medium tracking-wide">
                        Using {currentModelInfo.label} • {currentModelInfo.description}
                    </span>
                </div>

                <div
                    className="flex items-center gap-2.5 bg-white/[0.06] border border-white/[0.1] rounded-2xl backdrop-blur-sm focus-within:border-indigo-500/30 focus-within:bg-white/[0.09] focus-within:shadow-lg focus-within:shadow-indigo-500/5 transition-all duration-300"
                    style={{ padding: "6px 6px 6px 8px" }}
                >
                    {/* Mic button */}
                    <button
                        onClick={toggleListening}
                        className={`p-2.5 rounded-xl transition-all duration-200 flex-shrink-0 ${isListening
                            ? "bg-red-500/20 text-red-400 animate-pulse"
                            : "hover:bg-white/[0.08] text-white/35 hover:text-white/60"
                        }`}
                        title={isListening
                            ? (language === "id" ? "Berhenti mendengarkan" : "Stop listening")
                            : (language === "id" ? "Mulai input suara" : "Start voice input")}
                    >
                        {isListening ? <MicOff size={18} /> : <Mic size={18} />}
                    </button>

                    {/* Text input */}
                    <input
                        ref={inputRef}
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={isListening ? PLACEHOLDERS[language].listening : PLACEHOLDERS[language].typing}
                        disabled={isLoading || isListening}
                        className="flex-1 bg-transparent text-[14px] text-white placeholder-white/25 outline-none disabled:opacity-40 px-1"
                        style={{ height: "44px" }}
                    />

                    {/* Send button — circular with gradient */}
                    <button
                        onClick={() => sendMessage()}
                        disabled={!input.trim() || isLoading}
                        className="w-10 h-10 rounded-full bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 disabled:opacity-15 disabled:from-slate-700 disabled:to-slate-700 text-white transition-all duration-200 shadow-lg shadow-indigo-900/25 active:scale-90 hover:scale-105 flex items-center justify-center flex-shrink-0"
                    >
                        <Send size={15} className={`transition-transform duration-200 ${input.trim() && !isLoading ? "translate-x-[1px] -translate-y-[0.5px]" : ""}`} />
                    </button>
                </div>
            </div>
        </div>
    );
}
