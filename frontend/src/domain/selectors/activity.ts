import type { ActivityEntry, DomainState } from "../state";

/** Newest first. */
export const selectActivity = (s: DomainState): readonly ActivityEntry[] => s.activity;

export const selectActivityForEntity = (s: DomainState, entityId: string): ActivityEntry[] =>
  s.activity.filter((a) => a.entityId === entityId);

/** The chain of events that led to `eventId`, root cause first, ending with the event itself. */
export function selectCausalChain(s: DomainState, eventId: string): ActivityEntry[] {
  const byId = new Map(s.activity.map((a) => [a.id, a]));
  const chain: ActivityEntry[] = [];
  const seen = new Set<string>();
  let cursor = byId.get(eventId);
  while (cursor && !seen.has(cursor.id)) {
    seen.add(cursor.id);
    chain.unshift(cursor);
    cursor = cursor.causedBy ? byId.get(cursor.causedBy) : undefined;
  }
  return chain;
}

/** Events directly caused by `eventId`, oldest first. */
export const selectEffectsOf = (s: DomainState, eventId: string): ActivityEntry[] =>
  s.activity.filter((a) => a.causedBy === eventId).reverse();
