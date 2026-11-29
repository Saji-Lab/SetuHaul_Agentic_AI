import { describe, expect, it } from "vitest";
import { createMockClock } from "./mock-clock";

function fakeSource(startMs = 1_000_000) {
  let t = startMs;
  return { source: () => t, tick: (ms: number) => (t += ms) };
}

describe("mock clock", () => {
  it("starts at the given mock time and does not drift within a minute", () => {
    const f = fakeSource();
    const clock = createMockClock({ start: "2026-11-23T12:00:00", source: f.source });
    expect(clock.now()).toBe("2026-11-23T12:00:00");
    f.tick(59_000);
    expect(clock.now()).toBe("2026-11-23T12:00:00");
  });

  it("advances one mock minute per real minute", () => {
    const f = fakeSource();
    const clock = createMockClock({ start: "2026-11-23T12:00:00", source: f.source });
    f.tick(3 * 60_000);
    expect(clock.now()).toBe("2026-11-23T12:03:00");
  });

  it("advances manually and ignores invalid or negative amounts", () => {
    const f = fakeSource();
    const clock = createMockClock({ start: "2026-11-23T23:50:00", source: f.source });
    clock.advance(15);
    clock.advance(-30);
    clock.advance(Number.NaN);
    expect(clock.now()).toBe("2026-11-24T00:05:00");
  });

  it("never runs backwards if the real source does", () => {
    const f = fakeSource();
    const clock = createMockClock({ start: "2026-11-23T12:00:00", source: f.source });
    f.tick(-10 * 60_000);
    expect(clock.now()).toBe("2026-11-23T12:00:00");
  });

  it("set() rebases the clock", () => {
    const f = fakeSource();
    const clock = createMockClock({ start: "2026-11-23T12:00:00", source: f.source });
    f.tick(5 * 60_000);
    clock.advance(10);
    clock.set("2026-11-23T09:00:00");
    expect(clock.now()).toBe("2026-11-23T09:00:00");
    f.tick(60_000);
    expect(clock.now()).toBe("2026-11-23T09:01:00");
  });
});
