"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Bot,
  User,
  Send,
  Sparkles,
  BookOpen,
  Database,
  LineChart,
  Boxes,
  AlertTriangle,
  FileText,
  RotateCcw,
} from "lucide-react";
import { api, ChatResult } from "@/lib/api";

interface Message {
  id: string;
  sender: "user" | "assistant";
  text: string;
  intent?: string;
  toolUsed?: string;
  provenance?: string;
  citations?: string[];
  data?: any;
  timestamp: string;
}

const SUGGESTED_PROMPTS = [
  "Tampilkan 5 produk terlaris",
  "Prediksi permintaan produk 13 cabang 44 untuk 14 hari ke depan",
  "Evaluasi stok produk 13 cabang 44",
  "Tampilkan anomali penjualan kritis terbaru",
  "Apa kebijakan safety stock dan reorder point?",
  "Peringkat penjualan per cabang tertinggi",
];

const STARTER_CARDS = [
  {
    title: "Analisis Penjualan",
    subtitle: "Cek produk & cabang dengan penjualan tertinggi",
    prompt: "Tampilkan 5 produk terlaris",
    icon: Database,
    accent: "bg-sky-50 text-sky-600 border-sky-100",
  },
  {
    title: "Prediksi Permintaan (ML)",
    subtitle: "Proyeksi LightGBM 7, 14, atau 30 hari ke depan",
    prompt: "Prediksi permintaan produk 13 cabang 44 untuk 14 hari ke depan",
    icon: LineChart,
    accent: "bg-indigo-50 text-indigo-600 border-indigo-100",
  },
  {
    title: "Optimasi & Evaluasi Stok",
    subtitle: "Hitung Safety Stock, ROP, dan rekomendasi restock",
    prompt: "Evaluasi stok produk 13 cabang 44",
    icon: Boxes,
    accent: "bg-emerald-50 text-emerald-600 border-emerald-100",
  },
  {
    title: "Deteksi Anomali & SOP",
    subtitle: "Lacak lonjakan tak wajar atau cek aturan SOP",
    prompt: "Tampilkan anomali penjualan kritis terbaru",
    icon: AlertTriangle,
    accent: "bg-amber-50 text-amber-600 border-amber-100",
  },
];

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

function renderInlineMarkdown(text: string): React.ReactNode {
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
      const code = tok.slice(1, -1);
      if (code.length > 60) {
        return (
          <pre
            key={i}
            className="mt-1.5 mb-2 overflow-x-auto rounded-lg bg-slate-900 px-3 py-2 font-mono text-[11px] leading-relaxed text-sky-300"
          >
            <code>{code}</code>
          </pre>
        );
      }
      return (
        <code
          key={i}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800"
        >
          {code}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function FormattedMarkdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    // Markdown Table
    if (
      line.startsWith("|") &&
      i + 1 < lines.length &&
      /^\|[\s\-:|]+\|$/.test(lines[i + 1].trim())
    ) {
      const headers = line
        .slice(1, -1)
        .split("|")
        .map((h) => h.trim());
      i += 2; // skip header & separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cols = lines[i]
          .trim()
          .slice(1, -1)
          .split("|")
          .map((c) => c.trim());
        rows.push(cols);
        i++;
      }
      blocks.push(
        <div
          key={`tbl_${i}`}
          className="my-2.5 overflow-x-auto rounded-xl border border-slate-200"
        >
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50">
              <tr>
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="whitespace-nowrap px-3 py-2 text-left font-bold uppercase tracking-wider text-slate-600"
                  >
                    {h.replace(/_/g, " ")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50/70">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="whitespace-nowrap px-3 py-2 text-slate-700"
                    >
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

    // Headings
    if (line.startsWith("### ")) {
      blocks.push(
        <h3
          key={`h3_${i}`}
          className="mt-1 mb-1.5 text-sm font-bold text-slate-900 border-b border-slate-100 pb-1"
        >
          {line.slice(4)}
        </h3>
      );
      i++;
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push(
        <h2
          key={`h2_${i}`}
          className="mt-1 mb-2 text-base font-bold text-slate-900"
        >
          {line.slice(3)}
        </h2>
      );
      i++;
      continue;
    }

    // Bullet list
    if (line.startsWith("- ") || line.startsWith("* ")) {
      const items: string[] = [];
      while (
        i < lines.length &&
        (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("* "))
      ) {
        items.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(
        <ul key={`ul_${i}`} className="my-1.5 list-disc space-y-1 pl-5">
          {items.map((it, idx) => (
            <li key={idx}>{renderInlineMarkdown(it)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Collapsible Safe SQL block (clean ChatGPT/Gemini style)
    if (line.startsWith("**Generated Safe SQL:**")) {
      let sqlLine = lines[i];
      const btCount = (sqlLine.match(/`/g) || []).length;
      if (btCount % 2 === 1) {
        while (i + 1 < lines.length) {
          i++;
          sqlLine += " " + lines[i].trim();
          if ((sqlLine.match(/`/g) || []).length % 2 === 0) break;
        }
      }
      const match = sqlLine.match(/`([^`]+)`/);
      const sqlText = match ? match[1] : sqlLine;
      let metaText = "";
      if (i + 1 < lines.length && lines[i + 1].trim().startsWith("**Rows Returned:**")) {
        i++;
        metaText = lines[i].trim().replace(/\*\*/g, "");
      }
      blocks.push(
        <details
          key={`sql_${i}`}
          className="mt-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs text-slate-600"
        >
          <summary className="cursor-pointer select-none font-medium text-slate-600 hover:text-slate-900">
            Lihat Query Safe SQL {metaText ? `• ${metaText}` : ""}
          </summary>
          <pre className="mt-2 overflow-x-auto rounded-md bg-slate-900 p-2.5 font-mono text-[11px] leading-relaxed text-sky-300">
            <code>{sqlText}</code>
          </pre>
        </details>
      );
      i++;
      continue;
    }

    // Regular paragraph (supports multi-line backtick blocks like SQL)
    let para = lines[i];
    const backtickCount = (para.match(/`/g) || []).length;
    if (backtickCount % 2 === 1) {
      while (i + 1 < lines.length) {
        i++;
        para += " " + lines[i].trim();
        if ((para.match(/`/g) || []).length % 2 === 0) break;
      }
    }
    blocks.push(
      <p key={`p_${i}`} className="my-1">
        {renderInlineMarkdown(para)}
      </p>
    );
    i++;
  }

  return <div className="space-y-1">{blocks}</div>;
}

export default function AssistantPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const handleReset = () => {
    setMessages([]);
    setInput("");
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const handleSend = async (queryText?: string) => {
    const textToSend = queryText || input;
    if (!textToSend.trim() || loading) return;

    const userMsg: Message = {
      id: `user_${Date.now()}`,
      sender: "user",
      text: textToSend,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!queryText) setInput("");
    setLoading(true);

    try {
      const res: ChatResult = await api.chatAssistant(textToSend);
      const assistantMsg: Message = {
        id: `assistant_${Date.now()}`,
        sender: "assistant",
        text: res.answer,
        intent: res.intent,
        toolUsed: res.tool_used,
        provenance: res.provenance,
        citations: res.citations,
        data: res.data,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      const errorMsg: Message = {
        id: `assistant_err_${Date.now()}`,
        sender: "assistant",
        text: `Error processing request: ${err.message || "Failed to contact AI assistant."}`,
        intent: "ERROR",
        provenance: "ERROR",
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleWorkflowClick = async (workflowName: string, params: Record<string, any> = {}) => {
    setLoading(true);
    const userMsg: Message = {
      id: `user_${Date.now()}`,
      sender: "user",
      text: `Run workflow: ${workflowName}`,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setMessages((prev) => [...prev, userMsg]);

    try {
      const res = await api.executeWorkflow(workflowName, params);
      const assistantMsg: Message = {
        id: `assistant_${Date.now()}`,
        sender: "assistant",
        text: res.report,
        intent: "WORKFLOW",
        toolUsed: `workflow_${workflowName}`,
        provenance: res.provenance,
        citations: res.citations || [],
        data: res.data || res.sections,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      const errorMsg: Message = {
        id: `assistant_wf_err_${Date.now()}`,
        sender: "assistant",
        text: `Workflow execution error: ${err.message || "Failed to execute workflow."}`,
        intent: "ERROR",
        provenance: "ERROR",
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Top Assistant Header & Workflows */}
      <div className="flex flex-wrap items-center justify-between border-b border-slate-200 bg-slate-50/75 px-6 py-3.5 gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-600 text-white shadow-sm">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              SmartDist AI Copilot
            </h2>
            <p className="text-[11px] text-slate-500">
              Analisis Safe SQL • Prediksi LightGBM • Optimasi Stok • Referensi SOP
            </p>
          </div>
        </div>

        {/* Workflow shortcuts */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleWorkflowClick("executive_briefing")}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 transition"
          >
            <Sparkles className="h-3 w-3 text-sky-600" /> Ringkasan Eksekutif
          </button>
          <button
            onClick={() => handleWorkflowClick("replenishment_explanation", { product_id: 13, branch_id: 44 })}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 transition"
          >
            <Boxes className="h-3 w-3 text-emerald-600" /> Cek SOP Restock
          </button>
          <button
            onClick={() => handleWorkflowClick("anomaly_root_cause")}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 transition"
          >
            <AlertTriangle className="h-3 w-3 text-amber-600" /> Analisis Anomali
          </button>
          {messages.length > 0 && (
            <button
              onClick={handleReset}
              disabled={loading}
              title="Mulai percakapan baru"
              className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-500 shadow-sm hover:bg-slate-50 hover:text-slate-800 disabled:opacity-50 transition"
            >
              <RotateCcw className="h-3 w-3" /> Baru
            </button>
          )}
        </div>
      </div>

      {/* Messages Stream or Modern Welcome Hero */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-gradient-to-b from-slate-50/40 to-white">
        {messages.length === 0 && !loading && (
          <div className="mx-auto flex h-full max-w-3xl flex-col items-center justify-center py-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-md">
              <Sparkles className="h-7 w-7" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Halo! Ada yang bisa saya bantu hari ini?
            </h1>
            <p className="mt-2 max-w-xl text-sm text-slate-500">
              Tanyakan apa saja dalam Bahasa Indonesia atau Inggris — mulai dari analisis penjualan, prediksi permintaan LightGBM, evaluasi stok, deteksi anomali, hingga aturan SOP.
            </p>

            <div className="mt-7 grid w-full grid-cols-1 gap-3 sm:grid-cols-2 text-left">
              {STARTER_CARDS.map((card, idx) => {
                const IconComp = card.icon;
                return (
                  <button
                    key={idx}
                    onClick={() => handleSend(card.prompt)}
                    className="group flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-sky-300 hover:shadow-md transition"
                  >
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${card.accent}`}>
                      <IconComp className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 group-hover:text-sky-700 transition">
                        {card.title}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {card.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex gap-3 ${
              msg.sender === "user" ? "ml-auto max-w-2xl flex-row-reverse" : "mr-auto max-w-4xl w-full"
            }`}
          >
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                msg.sender === "user"
                  ? "bg-slate-800 text-white"
                  : "bg-sky-600 text-white shadow-sm"
              }`}
            >
              {msg.sender === "user" ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              {/* Meta tags for assistant */}
              {msg.sender === "assistant" && msg.intent && (
                <div className="flex flex-wrap items-center gap-2 text-[10px]">
                  <span className="rounded bg-sky-100 px-2 py-0.5 font-bold text-sky-800">
                    {msg.intent}
                  </span>
                  {msg.toolUsed && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                      Tool: {msg.toolUsed}
                    </span>
                  )}
                  {msg.provenance && (
                    <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-slate-500">
                      {msg.provenance}
                    </span>
                  )}
                  <span className="text-slate-400">{msg.timestamp}</span>
                </div>
              )}

              {/* Message Content */}
              <div
                className={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                  msg.sender === "user"
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-800"
                }`}
              >
                {msg.sender === "assistant" ? (
                  <FormattedMarkdown text={msg.text} />
                ) : (
                  msg.text
                )}

                {/* Citations block if any */}
                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500">
                    <span className="font-bold text-slate-700 flex items-center gap-1">
                      <BookOpen className="h-3 w-3 text-sky-600" /> Referensi SOP Terverifikasi:
                    </span>
                    <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[11px] text-sky-800">
                      {msg.citations.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex gap-3 max-w-3xl mr-auto items-center">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-600 text-white shadow-sm">
              <Bot className="h-4 w-4 animate-pulse" />
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 shadow-sm">
              <span className="inline-flex gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-bounce" />
                <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:150ms]" />
                <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-bounce [animation-delay:300ms]" />
              </span>
              <span>SmartDist AI sedang menganalisis data...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Suggested Prompts Toolbar (clean wrapped chips when chatting) */}
      {messages.length > 0 && (
        <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400 mr-1">
              Saran:
            </span>
            {SUGGESTED_PROMPTS.slice(0, 4).map((p, idx) => (
              <button
                key={idx}
                onClick={() => handleSend(p)}
                className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 transition"
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Input Box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="flex items-center gap-2 border-t border-slate-200 bg-white p-4"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Tanyakan tren penjualan, prediksi LightGBM, evaluasi stok, anomali, atau SOP..."
          className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-800 placeholder-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 focus:outline-none transition"
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm hover:bg-sky-700 disabled:opacity-50 transition"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

