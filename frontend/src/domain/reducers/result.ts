import type { DomainState } from "../state";

export type RejectionCode =
  | "duplicate-event"
  | "unknown-cause"
  | "unknown-entity"
  | "invalid-transition"
  | "entity-immutable"
  | "invalid-payload"
  | "unknown-event-type";

export interface Rejection {
  code: RejectionCode;
  message: string;
}

/** What a per-domain handler returns. The core reducer adds activity and processed-ID bookkeeping. */
export type HandlerOutcome = { ok: true; state: DomainState; summary: string } | { ok: false; rejection: Rejection };

export const accept = (state: DomainState, summary: string): HandlerOutcome => ({ ok: true, state, summary });
export const reject = (code: RejectionCode, message: string): HandlerOutcome => ({ ok: false, rejection: { code, message } });

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
export const isTimestamp = (v: unknown): v is string => typeof v === "string" && TIMESTAMP.test(v);

/** Replaces one entity in a map without mutating it. */
export function withEntity<T>(map: Readonly<Record<string, T>>, id: string, next: T): Readonly<Record<string, T>> {
  return { ...map, [id]: next };
}
