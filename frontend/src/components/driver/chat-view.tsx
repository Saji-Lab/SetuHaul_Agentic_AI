"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bot, CloudRain, FlaskConical, PhoneOff, Send, Trash2, TriangleAlert, Truck, Wrench, Clock, type LucideIcon } from "lucide-react";
import type { ChatFlow, ChatMessage } from "@/types/driver";
import { driverSession, useDriverSession } from "@/lib/driver-session";
import { DELAY_THRESHOLD_MINUTES, type DriverBootstrap } from "@/lib/driver-shipments";
import { diffMinutes } from "@/lib/format";
import { cn } from "@/lib/utils";
import { statusMeta } from "@/components/operations/badges";
import {
  SIMULATION_NOTICE,
  SUGGESTED_QUESTIONS,
  confirmationReply,
  greeting,
  handleMessage,
  type ReplyDraft,
} from "@/services/mocks/driver-chat-engine";
import { ChatCardView } from "./chat-cards";
import { bigInputClass } from "./driver-ui";
import { useDriverShipments } from "./use-driver-shipments";

const TYPING_DELAY_MS = 700;

const quickCards: { label: string; detail: string; message: string; icon: LucideIcon }[] = [
  { label: "Truck breakdown", detail: "Log it and see the impact", message: "My truck has broken down.", icon: Wrench },
  { label: "Stuck in traffic", detail: "Revise your ETA", message: "I am stuck in traffic.", icon: Truck },
  { label: "Weather disruption", detail: "Snow, ice, storms", message: "Bad weather is slowing me down.", icon: CloudRain },
  { label: "Missing my dock slot", detail: "Check the appointment", message: "I will miss my dock appointment.", icon: Clock },
  { label: "Can't reach dispatcher", detail: "Log the problem", message: "I can't reach my dispatcher.", icon: PhoneOff },
];

// A reply that is still "typing" when the driver leaves the page is committed at once so it is not lost.
let pending: { timer: ReturnType<typeof setTimeout>; commit: () => void } | null = null;

function clearPending() {
  pending = null;
}

function schedulePending(commit: () => void) {
  pending = { timer: setTimeout(commit, TYPING_DELAY_MS), commit };
}

function flushPending() {
  if (!pending) return;
  clearTimeout(pending.timer);
  pending.commit();
}

export function DriverChat({ data, driverName }: { data: DriverBootstrap; driverName: string }) {
  const shipments = useDriverShipments(data);
  const { chatMessages } = useDriverSession();
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const opening = greeting(driverName);
  const messages = chatMessages.length > 0 ? chatMessages : opening;
  const last = messages[messages.length - 1];
  const showQuickCards = chatMessages.length === 0;

  useEffect(() => flushPending, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, typing]);

  const reveal = (replies: ReplyDraft[], flow: ChatFlow) => {
    const commit = () => {
      clearPending();
      driverSession.chatPush(replies.map((r) => ({ ...r, role: "assistant" as const })), flow, opening);
      setTyping(false);
    };
    setTyping(true);
    schedulePending(commit);
  };

  const send = (raw: string) => {
    const text = raw.trim();
    if (!text || typing) return;
    const session = driverSession.get();
    driverSession.chatPush([{ role: "driver", text }], session.chatFlow, opening);
    setInput("");

    const result = handleMessage(text, session.chatFlow, shipments, driverName);
    if (result.resolution) driverSession.chatResolveProposal(result.resolution);

    let replies = result.replies;
    if (result.effect && session.chatFlow.proposal) {
      const proposal = session.chatFlow.proposal;
      const record = driverSession.applyChatEffect(result.effect);
      const base = data.shipments.find((s) => s.id === proposal.shipmentId);
      const delayed = base ? diffMinutes(base.plannedEta, result.effect.newEta ?? base.eta) > DELAY_THRESHOLD_MINUTES : false;
      const status = delayed ? "delayed" : (base?.status ?? "in-transit");
      replies = [confirmationReply(proposal, record, statusMeta[status].label)];
    }
    reveal(replies, result.flow);
  };

  const clear = () => {
    flushPending();
    driverSession.chatClear();
    setInput("");
  };

  return (
    <div className="mx-auto flex h-[calc(100dvh-11rem)] min-h-[26rem] max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm md:h-[calc(100dvh-8rem)]">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden>
          <Bot className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold leading-tight">SetuHaul AI Assistant</h1>
          <p className="flex items-center gap-1 text-xs font-medium text-amber-800">
            <FlaskConical className="size-3" aria-hidden /> Simulated demonstration
          </p>
        </div>
        <button
          type="button"
          onClick={clear}
          disabled={chatMessages.length === 0}
          className="flex min-h-10 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-semibold outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40"
        >
          <Trash2 className="size-4" aria-hidden /> <span className="hidden sm:inline">Clear conversation</span>
          <span className="sm:hidden">Clear</span>
        </button>
      </header>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-muted/30 px-3 py-4 sm:px-4" role="log" aria-live="polite" aria-label="Conversation">
        {messages.map((m) => (
          <Bubble key={m.id} message={m} shipments={shipments} isLast={m === last} busy={typing} onAnswer={send} />
        ))}
        {typing && (
          <div className="flex items-end gap-2" role="status" aria-label="Assistant is typing">
            <span className="flex gap-1 rounded-2xl rounded-bl-sm border border-border bg-card px-4 py-3" aria-hidden>
              {[0, 150, 300].map((d) => (
                <span key={d} className="size-2 animate-bounce rounded-full bg-muted-foreground/60" style={{ animationDelay: `${d}ms` }} />
              ))}
            </span>
            <span className="sr-only">Assistant is typing</span>
          </div>
        )}
        {showQuickCards && (
          <section aria-label="Quick actions" className="space-y-2 pt-2">
            <h2 className="text-sm font-semibold text-muted-foreground">Quick actions</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {quickCards.map(({ label, detail, message, icon: Icon }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => send(message)}
                  disabled={typing}
                  className="flex min-h-16 items-center gap-3 rounded-xl border-2 border-border bg-card p-3 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/60 disabled:opacity-50"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span>
                    <span className="block text-base font-semibold">{label}</span>
                    <span className="block text-sm text-muted-foreground">{detail}</span>
                  </span>
                </button>
              ))}
              <Link
                href="/driver/exceptions"
                className="flex min-h-16 items-center gap-3 rounded-xl border-2 border-dashed border-border p-3 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/60"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                  <TriangleAlert className="size-5" aria-hidden />
                </span>
                <span>
                  <span className="block text-base font-semibold">Use the report form</span>
                  <span className="block text-sm text-muted-foreground">Prefer typing details yourself</span>
                </span>
              </Link>
            </div>
          </section>
        )}
      </div>

      <div className="border-t border-border bg-card">
        <div className="flex gap-2 overflow-x-auto px-3 pt-3 sm:px-4" role="group" aria-label="Suggested questions">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => send(q)}
              disabled={typing}
              className="min-h-10 shrink-0 rounded-full border border-border bg-background px-4 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); send(input); }}
          className="flex gap-2 p-3 sm:px-4"
        >
          <label htmlFor="chat-input" className="sr-only">Message to the assistant</label>
          <input
            id="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type what's happening…"
            autoComplete="off"
            maxLength={300}
            className={cn(bigInputClass, "flex-1")}
          />
          <button
            type="submit"
            disabled={typing || !input.trim()}
            aria-label="Send message"
            className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/60 disabled:opacity-50"
          >
            <Send className="size-5" aria-hidden />
          </button>
        </form>
        <p className="px-4 pb-3 text-xs text-muted-foreground">{SIMULATION_NOTICE}</p>
      </div>
    </div>
  );
}

function Bubble({
  message: m,
  shipments,
  isLast,
  busy,
  onAnswer,
}: {
  message: ChatMessage;
  shipments: ReturnType<typeof useDriverShipments>;
  isLast: boolean;
  busy: boolean;
  onAnswer: (text: string) => void;
}) {
  const mine = m.role === "driver";
  const hasPendingProposal = m.card?.kind === "proposal" && m.card.state === "pending";
  return (
    <div className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[92%] rounded-2xl px-4 py-2.5 text-base sm:max-w-[85%]",
          mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm border border-border bg-card",
        )}
      >
        <p className="whitespace-pre-line">{m.text}</p>
        {m.card && <ChatCardView card={m.card} shipments={shipments} active={isLast} busy={busy} onAnswer={onAnswer} />}
      </div>
      {m.at && <span className="mt-0.5 px-1 text-xs text-muted-foreground">{mine ? "You" : "Assistant"} · {m.at.slice(11, 16)}</span>}
      {isLast && !mine && !busy && !hasPendingProposal && m.quickReplies && m.quickReplies.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Reply options">
          {m.quickReplies.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onAnswer(q)}
              className="min-h-10 rounded-full border-2 border-primary/40 bg-card px-4 text-sm font-semibold text-primary outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
            >
              {q}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
