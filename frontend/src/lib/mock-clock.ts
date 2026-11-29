// The single mock clock for the shared demo store.
//
// It starts from the dataset's mock "now" and advances one mock minute per real minute, matching
// the driver session's clock. The real time source is injectable, so tests control it completely;
// this is the only place the shared domain layer reads real time.
import { shiftTimestamp } from "@/lib/format";

export interface MockClock {
  /** Current mock time, "YYYY-MM-DDTHH:mm:ss". Never earlier than the last `set` value. */
  now(): string;
  /** Moves the clock forward by whole minutes (for demos and tests). Negative values are ignored. */
  advance(minutes: number): void;
  /** Rebases the clock to `timestamp`; it advances from there. Used on reset and rehydration. */
  set(timestamp: string): void;
}

export interface MockClockOptions {
  /** Mock time the clock starts at. */
  start: string;
  /** Real milliseconds source. Defaults to `Date.now`. */
  source?: () => number;
}

export function createMockClock({ start, source = () => Date.now() }: MockClockOptions): MockClock {
  let base = start;
  let anchor = source();
  let manualMinutes = 0;
  return {
    now() {
      const elapsed = Math.max(0, Math.floor((source() - anchor) / 60000));
      return shiftTimestamp(base, elapsed + manualMinutes);
    },
    advance(minutes) {
      if (Number.isFinite(minutes) && minutes > 0) manualMinutes += Math.floor(minutes);
    },
    set(timestamp) {
      base = timestamp;
      anchor = source();
      manualMinutes = 0;
    },
  };
}
