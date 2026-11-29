"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, RefreshCw, Send, ShieldCheck, TriangleAlert, Truck } from "lucide-react";
import { useRouter } from "next/navigation";
import { getAccessToken, signOut } from "@/lib/api/cognito-auth";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { driverChatApi, type ApiChatMessage, type ChatShipment } from "@/services/driver-chat-api";
import { bigInputClass, bigSecondaryClass } from "./driver-ui";

type Phase = "checking" | "loading" | "ready" | "error";

function describe(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return "The SetuHaul service is unavailable. Check that the backend is running, then retry.";
    if (e.status === 403) return "You don't have driver access for this shipment.";
    if (e.status === 409) return e.message || "This shipment is no longer eligible for chat.";
    return e.message;
  }
  return "Something went wrong. Please retry.";
}

// Live, authenticated Driver Chat. Conversation history and AI replies come only from the backend.
export function LiveDriverChat() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("checking");
  const [error, setError] = useState<string | null>(null);
  const [shipments, setShipments] = useState<ChatShipment[]>([]);
  const [shipmentId, setShipmentId] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ApiChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const pendingId = useRef<{ text: string; id: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.unauthenticated) {
      signOut();
      router.replace("/driver/login");
      return;
    }
    setError(describe(e));
    setPhase("error");
  }, [router]);

  const openShipment = useCallback(async (id: string) => {
    setPhase("loading");
    setError(null);
    setShipmentId(id);
    setMessages([]);
    setNotice(null);
    try {
      const tid = await driverChatApi.openConversation(id);
      setThreadId(tid);
      setMessages(await driverChatApi.getMessages(tid));
      setPhase("ready");
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  const load = useCallback(async () => {
    setPhase("loading");
    setError(null);
    try {
      const list = await driverChatApi.listShipments();
      setShipments(list);
      if (list.length === 0) {
        setPhase("ready");
        return;
      }
      await openShipment(shipmentId && list.some((s) => s.shipment_id === shipmentId) ? shipmentId : list[0].shipment_id);
    } catch (e) {
      fail(e);
    }
  }, [fail, openShipment, shipmentId]);

  useEffect(() => {
    // Initial session check on mount (sessionStorage is client-only).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (getAccessToken()) void load();
    else router.replace("/driver/login");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, sending]);

  const send = async () => {
    const text = input.trim();
    if (!text || !threadId || sending) return;
    // A retry of the same text reuses its id so the backend de-duplicates instead of re-running the agent.
    if (pendingId.current?.text !== text) pendingId.current = { text, id: crypto.randomUUID() };
    setSending(true);
    setSendError(null);
    try {
      const r = await driverChatApi.sendMessage(threadId, text, pendingId.current.id);
      pendingId.current = null;
      setInput("");
      // Re-read history from the backend so the view is exactly what is persisted.
      setMessages(await driverChatApi.getMessages(threadId));
      setNotice(r.agent_status === "unavailable" ? (r.agent_error ?? "Your message was received, but the assistant could not respond right now.") : null);
    } catch (e) {
      if (e instanceof ApiError && e.unauthenticated) fail(e);
      else setSendError(describe(e));
    } finally {
      setSending(false);
    }
  };

  const current = shipments.find((s) => s.shipment_id === shipmentId);

  if (phase === "checking") return <Shell><p className="p-6 text-muted-foreground">Checking sign-in…</p></Shell>;

  return (
    <Shell
    >
      {shipments.length > 0 && (
        <div className="flex items-center gap-2 border-b border-border px-4 py-2">
          <Truck className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <label htmlFor="live-shipment" className="sr-only">Shipment</label>
          <select
            id="live-shipment"
            value={shipmentId ?? ""}
            onChange={(e) => void openShipment(e.target.value)}
            disabled={sending || phase === "loading"}
            className="min-h-10 flex-1 rounded-lg border border-input bg-background px-2 text-sm font-medium"
          >
            {shipments.map((s) => (
              <option key={s.shipment_id} value={s.shipment_id}>
                {s.shipment_id}{s.order_reference ? ` · ${s.order_reference}` : ""}
              </option>
            ))}
          </select>
        </div>
      )}
      {current && (
        <p className="border-b border-border bg-muted/40 px-4 py-2 text-sm" data-testid="selected-shipment">
          <span className="font-semibold">Shipment {current.shipment_id}</span>
          {current.origin_city && <> · from {current.origin_city}</>}
          {current.destination_facility_id && <> · to {current.destination_facility_id}</>}
          {" · "}{current.current_status.replace(/_/g, " ").toLowerCase()}
        </p>
      )}

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-muted/30 px-3 py-4 sm:px-4" role="log" aria-live="polite" aria-label="Conversation">
        {phase === "loading" && <p className="text-muted-foreground" role="status">Loading conversation…</p>}
        {phase === "error" && (
          <div role="alert" className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            <p className="flex items-center gap-2 font-semibold"><TriangleAlert className="size-4" aria-hidden /> {error}</p>
            <button type="button" onClick={() => void load()} className={bigSecondaryClass}>
              <RefreshCw className="size-4" aria-hidden /> Retry
            </button>
          </div>
        )}
        {phase === "ready" && shipments.length === 0 && (
          <p className="rounded-xl border border-border bg-card p-4 text-muted-foreground">You have no shipments eligible for chat right now.</p>
        )}
        {phase === "ready" && current && messages.length === 0 && (
          <p className="text-muted-foreground">No messages yet for this shipment. Tell the assistant what&apos;s happening.</p>
        )}
        {messages.map((m) => {
          const mine = m.sender_type === "DRIVER";
          return (
            <div key={m.chat_message_id} className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
              <div className={cn("max-w-[92%] rounded-2xl px-4 py-2.5 text-base sm:max-w-[85%]", mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm border border-border bg-card")}>
                <p className="whitespace-pre-line">{m.message_text}</p>
              </div>
              <span className="mt-0.5 px-1 text-xs text-muted-foreground">
                {mine ? "You" : m.sender_type === "AGENT" ? "Assistant" : m.sender_type} · {m.message_ts.slice(11, 16)}
              </span>
            </div>
          );
        })}
        {sending && <p className="text-sm text-muted-foreground" role="status">Sending… the assistant is replying.</p>}
        {notice && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{notice}</p>}
      </div>

      <div className="border-t border-border bg-card">
        {sendError && (
          <p role="alert" className="px-4 pt-3 text-sm font-medium text-destructive">
            {sendError} <button type="button" onClick={() => void send()} className="underline">Retry send</button>
          </p>
        )}
        <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex gap-2 p-3 sm:px-4">
          <label htmlFor="live-chat-input" className="sr-only">Message to the assistant</label>
          <input
            id="live-chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type what's happening…"
            autoComplete="off"
            maxLength={4000}
            disabled={phase !== "ready" || !threadId}
            className={cn(bigInputClass, "flex-1")}
          />
          <button
            type="submit"
            disabled={sending || phase !== "ready" || !threadId || !input.trim()}
            aria-label="Send message"
            className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50"
          >
            <Send className="size-5" aria-hidden />
          </button>
        </form>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex h-[calc(100dvh-11rem)] min-h-[26rem] max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm md:h-[calc(100dvh-8rem)]">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden>
          <Bot className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold leading-tight">SetuHaul AI Assistant</h1>
          <p className="flex items-center gap-1 text-xs font-medium text-emerald-800">
            <ShieldCheck className="size-3" aria-hidden /> Live · signed-in backend conversation
          </p>
        </div>
      </header>
      {children}
    </div>
  );
}
