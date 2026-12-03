"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  User,
  Send,
  X,
  Sparkles,
  Maximize2,
  RotateCcw,
  BookOpen,
} from "lucide-react";
import { api, ChatResult } from "@/lib/api";

interface ChatMessage {
  id: string;
  sender: "user" | "assistant";
  text: string;
  intent?: string;
  citations?: string[];
  timestamp: string;
}

function formatCellValue(cell: string): string {
  const trimmed = cell.trim();
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!isNaN(num) && Math.abs(num) >= 1000) {
      return num.toLocaleString("en-US", { maximumFractionDigits: 2 });
    }
  }
  return trimmed;
}

function renderInline(text: string): React.ReactNode {
  const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith("**") && tok.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-slate-900">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return (
        <em key={i} className="italic text-slate-600">
          {tok.slice(1, -1)}
        </em>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`")) {
      return (
        <code
          key={i}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-slate-800"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function CompactMarkdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    if (
      line.startsWith("|") &&
      i + 1 < lines.length &&
      /^\|[\s\-:|]+\|$/.test(lines[i + 1].trim())
    ) {
      const headers = line.slice(1, -1).split("|").map((h) => h.trim());
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(lines[i].trim().slice(1, -1).split("|").map((c) => c.trim()));
        i++;
      }
      blocks.push(
        <div key={`t_${i}`} className="my-2 overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-[11px]">
            <thead className="bg-slate-50">
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx} className="whitespace-nowrap px-2 py-1.5 text-left font-bold uppercase text-slate-600">
                    {h.replace(/_/g, " ")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="whitespace-nowrap px-2 py-1.5 text-slate-700">
                      {formatCellValue(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (line.startsWith("**Generated Safe SQL:**")) {
      let sqlLine = lines[i];
      if ((sqlLine.match(/`/g) || []).length % 2 === 1) {
        while (i + 1 < lines.length) {
          i++;
          sqlLine += " " + lines[i].trim();
          if ((sqlLine.match(/`/g) || []).length % 2 === 0) break;
        }
      }
      const match = sqlLine.match(/`([^`]+)`/);
      const sqlText = match ? match[1] : sqlLine;
      if (i + 1 < lines.length && lines[i + 1].trim().startsWith("**Rows Returned:**")) {
        i++;
      }
      blocks.push(
        <details key={`sql_${i}`} className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600">
          <summary className="cursor-pointer font-medium hover:text-slate-900">
            Lihat Query Safe SQL
          </summary>
          <pre className="mt-1.5 overflow-x-auto rounded bg-slate-900 p-2 font-mono text-[10px] text-sky-300">
            <code>{sqlText}</code>
          </pre>
        </details>
      );
      i++;
      continue;
    }

    if (line.startsWith("- ") || line.startsWith("* ")) {
      const items: string[] = [];
      while (i < lines.length && (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("* "))) {
        items.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(
        <ul key={`ul_${i}`} className="my-1 list-disc space-y-1 pl-4">
          {items.map((it, idx) => (
            <li key={idx}>{renderInline(it)}</li>
          ))}
        </ul>
      );
      continue;
    }

    blocks.push(
      <p key={`p_${i}`} className="my-1">
        {renderInline(line.replace(/^#{1,4}\s+/, ""))}
      </p>
    );
    i++;
  }

  return <div className="space-y-1">{blocks}</div>;
}

export const FloatingChatbot: React.FC = () => {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, isOpen]);

  // Hide floating widget on full-screen /assistant or /login pages
  if (pathname === "/assistant" || pathname === "/login") {
    return null;
  }

  const handleSend = async (textOverride?: string) => {
    const query = (textOverride ?? input).trim();
    if (!query || loading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      sender: "user",
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput("");
    setLoading(true);

    try {
      const res: ChatResult = await api.chatAssistant(query);
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          sender: "assistant",
          text: res.answer,
          intent: res.intent,
          citations: res.citations,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          sender: "assistant",
          text: `Maaf, terjadi kendala saat menghubungi AI Assistant: ${err?.message || "Silakan coba lagi."}`,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end">
      {/* Floating Chat Popup Window */}
      {isOpen && (
        <div className="mb-3 flex h-[540px] w-[390px] sm:w-[430px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between bg-gradient-to-r from-sky-600 to-indigo-600 px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 backdrop-blur-sm">
                <Bot className="h-5 w-5 text-white" />
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-indigo-600 bg-emerald-400" />
              </div>
              <div>
                <div className="text-sm font-bold leading-tight">SmartDist AI Copilot</div>
                <div className="text-[11px] text-sky-100">Asisten Analitik &amp; Inventaris • Online</div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  onClick={() => setMessages([])}
                  title="Percakapan baru"
                  className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white transition"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
              <Link
                href="/assistant"
                onClick={() => setIsOpen(false)}
                title="Buka layar penuh"
                className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white transition"
              >
                <Maximize2 className="h-4 w-4" />
              </Link>
              <button
                onClick={() => setIsOpen(false)}
                title="Tutup chat"
                className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto bg-slate-50/60 p-4 space-y-3.5">
            {messages.length === 0 && !loading && (
              <div className="flex h-full flex-col items-center justify-center text-center px-2">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-600">
                  <Sparkles className="h-6 w-6" />
                </div>
                <p className="text-sm font-bold text-slate-900">
                  Halo! Ada yang bisa saya bantu?
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Tanya penjualan, prediksi LightGBM, stok, anomali, atau SOP langsung dari sini.
                </p>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-2 ${m.sender === "user" ? "justify-end" : "justify-start"}`}
              >
                {m.sender === "assistant" && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-600 text-white">
                    <Bot className="h-3.5 w-3.5" />
                  </div>
                )}
                <div
                  className={`min-w-0 max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm ${
                    m.sender === "user"
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  {m.sender === "assistant" ? <CompactMarkdown text={m.text} /> : m.text}
                  {m.citations && m.citations.length > 0 && (
                    <div className="mt-2 border-t border-slate-100 pt-1.5 text-[10px] text-sky-700">
                      <span className="font-semibold flex items-center gap-1 text-slate-600">
                        <BookOpen className="h-3 w-3 text-sky-600" /> Referensi SOP:
                      </span>
                      <ul className="mt-0.5 list-disc pl-3.5">
                        {m.citations.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                {m.sender === "user" && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-white">
                    <User className="h-3.5 w-3.5" />
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-600 text-white">
                  <Bot className="h-3.5 w-3.5 animate-pulse" />
                </div>
                <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
                  <span className="inline-flex gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-bounce" />
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:150ms]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:300ms]" />
                  </span>
                  <span>Menganalisis...</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tanya SmartDist AI..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm hover:bg-sky-700 disabled:opacity-50 transition"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Button */}
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Buka SmartDist AI Chatbot"
        className="group relative flex items-center gap-2 rounded-full bg-gradient-to-r from-sky-600 to-indigo-600 px-4 py-3 text-white shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 transition-all"
      >
        <span className="relative flex h-6 w-6 items-center justify-center">
          {isOpen ? <X className="h-5 w-5" /> : <Bot className="h-5 w-5" />}
          {!isOpen && (
            <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
            </span>
          )}
        </span>
        <span className="text-xs font-bold tracking-wide pr-1">
          {isOpen ? "Tutup AI" : "Tanya AI"}
        </span>
      </button>
    </div>
  );
};

