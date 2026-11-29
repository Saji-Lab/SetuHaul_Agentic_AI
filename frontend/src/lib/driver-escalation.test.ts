import { beforeEach, describe, expect, it } from "vitest";
import { reduceDomainState } from "@/domain/reducer";
import { createDomainState, type DomainState } from "@/domain/state";
import { fixtureSeed, fixtureState, makeEvent, T0 } from "@/domain/test-fixtures";
import { nextAgentTaskId, selectAgentTasksForException } from "@/domain/selectors/agents";
import { findReusableException, nextExceptionId } from "@/domain/selectors/exceptions";
import { createDemoStore, type StorageLike } from "@/lib/demo-store";
import { createDriverSession } from "@/lib/driver-session";
import { liveAgentTasks, liveExceptions } from "@/lib/live-shipments";
import { createMockClock } from "@/lib/mock-clock";
import { buildGeneratedTaskDetail } from "@/services/mocks/mock-agent-operations";
import { getAgentTasks } from "@/services/mocks/mock-agent-operations";
import { buildGeneratedExceptionDetail, getExceptions } from "@/services/mocks/mock-exception-approval";
import { createSeedState } from "@/services/mocks/mock-domain-state";
import { driverAssignments } from "@/services/mocks/mock-driver";
import type { DriverExceptionRecord } from "@/types/driver";
import { selectDriverDerived } from "@/domain/selectors/driver";

function memoryStorage(): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  };
}

let nowMs = 0;
function setup(opts: { seed?: () => DomainState; storage?: ReturnType<typeof memoryStorage> } = {}) {
  const storage = opts.storage ?? memoryStorage();
  const clock = createMockClock({ start: T0, source: () => nowMs });
  const store = createDemoStore({ seed: opts.seed ?? fixtureState, storage, clock });
  const session = createDriverSession({ store, storage: null });
  return { storage, store, driver: session.api };
}

const report = (shipmentId: string, category: DriverExceptionRecord["category"] = "vehicle-breakdown", extra: Partial<DriverExceptionRecord> = {}) => ({
  shipmentId,
  category,
  description: "Engine overheated",
  location: "I-80 near Toledo, OH",
  delayMinutes: 120,
  revisedEta: null,
  notes: "Waiting for roadside support",
  ...extra,
});

beforeEach(() => {
  nowMs = 1_000_000;
});

describe("agent-task.created reducer", () => {
  const task = (over = {}) => ({ ...fixtureSeed.agentTasks[0], id: "TK-6001", exceptionId: "EX-1", status: "queued" as const, ...over });
  const create = (t: ReturnType<typeof task>, state = fixtureState()) =>
    reduceDomainState(state, makeEvent({ type: "agent-task.created", entityId: t.id, payload: { task: t } }));

  it("adds a queued task linked to an existing exception and shipment", () => {
    const r = create(task());
    expect(r.status).toBe("applied");
    expect(r.state.agentTasks["TK-6001"].exceptionId).toBe("EX-1");
  });

  it("rejects duplicate IDs, unknown links, a mismatched shipment and non-queued tasks", () => {
    expect(create(task({ id: "TASK-1" })).status).toBe("rejected");
    expect(create(task({ exceptionId: "EX-404" })).status).toBe("rejected");
    expect(create(task({ shipmentId: "SH-404" })).status).toBe("rejected");
    expect(create(task({ shipmentId: "SH-3" })).status).toBe("rejected"); // EX-1 belongs to SH-1
    expect(create(task({ status: "running" as never })).status).toBe("rejected");
    const wrongEntity = reduceDomainState(fixtureState(), makeEvent({ type: "agent-task.created", entityId: "TK-1", payload: { task: task() } }));
    expect(wrongEntity.status).toBe("rejected");
  });
});

describe("driver report creates a linked Operations exception and agent task", () => {
  it("creates one exception and one task with the agreed IDs and relationships", () => {
    const { store, driver } = setup();
    const rec = driver.reportException(report("SH-1"), "form");
    const s = store.getSnapshot();

    expect(rec.id).toMatch(/^EX-SIM-/);
    expect(rec.operationsExceptionId).toBe("EX-3100");
    expect(rec.agentTaskId).toBe("TK-6001");

    const ex = s.exceptions["EX-3100"];
    expect(ex).toMatchObject({
      type: "Vehicle breakdown",
      status: "open",
      shipmentId: "SH-1",
      carrier: "Acme",
      facilityId: "f-1",
      category: "vehicle-breakdown",
      source: "driver",
      severity: "high",
      owner: null,
      approvalId: null,
    });
    expect(ex.id).not.toMatch(/SIM/);

    const task = s.agentTasks["TK-6001"];
    expect(task).toMatchObject({
      agentId: "AGT-106",
      agentName: "Exception Resolution Agent",
      shipmentId: "SH-1",
      exceptionId: "EX-3100",
      facilityId: ex.facilityId,
      status: "queued",
      priority: ex.severity,
    });
  });

  it("raises severity for long delays", () => {
    const { store, driver } = setup();
    driver.reportException(report("SH-1", "traffic-delay", { delayMinutes: 300 }), "form");
    expect(store.getSnapshot().exceptions["EX-3100"].severity).toBe("high"); // medium base + 1
  });

  it("links events causally: report -> exception.created -> agent-task.created", () => {
    const { store, driver } = setup();
    driver.reportException(report("SH-1"), "form");
    const events = store.getEvents();
    const reported = events.find((e) => e.type === "driver.exception.reported")!;
    const exception = events.find((e) => e.type === "exception.created")!;
    const task = events.find((e) => e.type === "agent-task.created")!;
    expect(reported.causedBy).toBeNull();
    expect(exception.causedBy).toBe(reported.id);
    expect(task.causedBy).toBe(exception.id);
    expect(exception.entityId).toBe("EX-3100");
    expect(task.entityId).toBe("TK-6001");
  });

  it("applies the same escalation to a confirmed chat breakdown", () => {
    const { store, driver } = setup();
    const created = driver.applyChatEffect({
      shipmentId: "SH-1",
      exception: report("SH-1"),
      newEta: null,
      activityMessage: "Vehicle breakdown logged via simulated chat",
    });
    expect(created?.source).toBe("chat");
    expect(created?.operationsExceptionId).toBe("EX-3100");
    expect(store.getSnapshot().agentTasks["TK-6001"].exceptionId).toBe("EX-3100");
  });

  it("keeps the ETA update caused by the report", () => {
    const { store, driver } = setup();
    driver.reportException(report("SH-1", "traffic-delay", { revisedEta: "2026-11-23T18:00:00" }), "form");
    expect(store.getSnapshot().shipments["SH-1"].eta).toBe("2026-11-23T18:00:00");
    const reported = store.getEvents().find((e) => e.type === "driver.exception.reported")!;
    expect(store.getEvents().find((e) => e.type === "shipment.eta.updated")!.causedBy).toBe(reported.id);
  });

  it("creates nothing in Operations when the report itself is rejected", () => {
    const { store, driver } = setup();
    driver.reportException(report("SH-404"), "form");
    expect(Object.keys(store.getSnapshot().exceptions)).toEqual(["EX-1"]);
    expect(store.getEvents()).toHaveLength(0);
  });
});

describe("duplicate handling", () => {
  it("reuses an open exception and its task for the same shipment and category", () => {
    const { store, driver } = setup();
    const first = driver.reportException(report("SH-1"), "form");
    const second = driver.reportException(report("SH-1", "vehicle-breakdown", { description: "Still stuck" }), "chat");
    const s = store.getSnapshot();
    expect(second.operationsExceptionId).toBe(first.operationsExceptionId);
    expect(second.agentTaskId).toBe(first.agentTaskId);
    expect(Object.keys(s.exceptions).sort()).toEqual(["EX-1", "EX-3100"]);
    expect(Object.keys(s.agentTasks).sort()).toEqual(["TASK-1", "TK-6001"]);
    expect(store.getEvents().filter((e) => e.type === "driver.exception.reported")).toHaveLength(2);
    expect(store.getEvents().filter((e) => e.type === "exception.created")).toHaveLength(1);
    expect(store.getEvents().filter((e) => e.type === "agent-task.created")).toHaveLength(1);
  });

  it("also reuses an investigating exception", () => {
    const { store, driver } = setup();
    driver.reportException(report("SH-1"), "form");
    store.dispatch({ type: "exception.updated", entityId: "EX-3100", payload: { status: "investigating" } });
    expect(driver.reportException(report("SH-1"), "form").operationsExceptionId).toBe("EX-3100");
  });

  it("creates a separate exception and task for a different category on the same shipment", () => {
    const { store, driver } = setup();
    driver.reportException(report("SH-1"), "form");
    const other = driver.reportException(report("SH-1", "weather-delay"), "form");
    expect(other.operationsExceptionId).toBe("EX-3101");
    expect(other.agentTaskId).toBe("TK-6002");
    expect(store.getSnapshot().exceptions["EX-3101"].category).toBe("weather-delay");
  });

  it("does not let a resolved or closed exception block a new report", () => {
    for (const status of ["resolved", "closed"] as const) {
      const { store, driver } = setup();
      driver.reportException(report("SH-1"), "form");
      store.dispatch({ type: "exception.updated", entityId: "EX-3100", payload: { status } });
      const again = driver.reportException(report("SH-1"), "form");
      expect(again.operationsExceptionId).toBe("EX-3101");
      expect(again.agentTaskId).toBe("TK-6002");
    }
  });

  it("reuses the existing task whatever its status, without creating a replacement", () => {
    const { store, driver } = setup();
    driver.reportException(report("SH-1"), "form");
    store.dispatch({ type: "agent-task.updated", entityId: "TK-6001", payload: { status: "running" } });
    store.dispatch({ type: "agent-task.updated", entityId: "TK-6001", payload: { status: "failed", resultSummary: "Tool failed" } });
    const again = driver.reportException(report("SH-1"), "form");
    expect(again.operationsExceptionId).toBe("EX-3100");
    expect(again.agentTaskId).toBe("TK-6001");
    expect(store.getSnapshot().agentTasks["TK-6001"].status).toBe("failed");
    expect(Object.keys(store.getSnapshot().agentTasks).sort()).toEqual(["TASK-1", "TK-6001"]);
  });

  it("merges into a seeded exception (matched by type) and reuses its seeded task", () => {
    const seed = () => createDomainState({ ...fixtureSeed, exceptions: [{ ...fixtureSeed.exceptions[0], type: "Traffic delay" }] });
    const { store, driver } = setup({ seed });
    const rec = driver.reportException(report("SH-1", "traffic-delay"), "form");
    expect(rec.operationsExceptionId).toBe("EX-1");
    expect(rec.agentTaskId).toBe("TASK-1");
    expect(Object.keys(store.getSnapshot().exceptions)).toEqual(["EX-1"]);
    expect(Object.keys(store.getSnapshot().agentTasks)).toEqual(["TASK-1"]);
  });

  it("creates the task when a reused exception has none", () => {
    const seed = () => createDomainState({ ...fixtureSeed, exceptions: [{ ...fixtureSeed.exceptions[0], type: "Traffic delay" }], agentTasks: [] });
    const { store, driver } = setup({ seed });
    const rec = driver.reportException(report("SH-1", "traffic-delay"), "form");
    expect(rec.operationsExceptionId).toBe("EX-1");
    expect(rec.agentTaskId).toBe("TK-6001");
    expect(store.getSnapshot().agentTasks["TK-6001"].exceptionId).toBe("EX-1");
    expect(store.getEvents().find((e) => e.type === "agent-task.created")!.causedBy).toBe(
      store.getEvents().find((e) => e.type === "driver.exception.reported")!.id,
    );
  });

  it("only matches open or investigating exceptions of the same shipment and category", () => {
    const s = fixtureState();
    expect(findReusableException(s, "SH-1", "other")).toBeUndefined();
    expect(findReusableException(s, "SH-3", "other")).toBeUndefined();
  });
});

describe("ID collisions", () => {
  it("skips IDs already used by seeded or generated records", () => {
    const seed = () =>
      createDomainState({
        ...fixtureSeed,
        exceptions: [...fixtureSeed.exceptions, { ...fixtureSeed.exceptions[0], id: "EX-3100" }, { ...fixtureSeed.exceptions[0], id: "EX-3105", type: "x" }],
        agentTasks: [...fixtureSeed.agentTasks, { ...fixtureSeed.agentTasks[0], id: "TK-6004", exceptionId: "EX-1" }],
      });
    const s = seed();
    expect(nextExceptionId(s)).toBe("EX-3106");
    expect(nextAgentTaskId(s)).toBe("TK-6005");
    const { driver } = setup({ seed });
    const rec = driver.reportException(report("SH-1"), "form");
    expect(rec.operationsExceptionId).toBe("EX-3106");
    expect(rec.agentTaskId).toBe("TK-6005");
  });

  it("never reuses an ID for consecutive reports", () => {
    const { store, driver } = setup();
    const ids = (["vehicle-breakdown", "weather-delay", "traffic-delay", "other"] as const).map((c) => driver.reportException(report("SH-1", c), "form"));
    expect(new Set(ids.map((r) => r.operationsExceptionId)).size).toBe(4);
    expect(new Set(ids.map((r) => r.agentTaskId)).size).toBe(4);
    expect(Object.keys(store.getSnapshot().exceptions)).toHaveLength(5);
  });

  it("continues after the real seed's highest IDs", () => {
    const s = createSeedState();
    expect(nextExceptionId(s)).toBe("EX-3100");
    expect(nextAgentTaskId(s)).toBe("TK-6001");
  });
});

describe("persistence and replay", () => {
  it("stores the generated IDs in the persisted events", () => {
    const { store, driver, storage } = setup();
    driver.reportException(report("SH-1"), "form");
    const saved = JSON.parse(storage.data["setuhaul.demo-state"]);
    const types = saved.events.map((e: { type: string }) => e.type);
    expect(types).toEqual(["driver.exception.reported", "exception.created", "agent-task.created"]);
    expect(saved.events[0].payload.exception).toMatchObject({ operationsExceptionId: "EX-3100", agentTaskId: "TK-6001" });
    expect(saved.events[1].payload.exception.id).toBe("EX-3100");
    expect(saved.events[2].payload.task).toMatchObject({ id: "TK-6001", exceptionId: "EX-3100" });
    expect(store.getEvents()).toHaveLength(3);
  });

  it("restores identical records after a reload and keeps allocating fresh IDs", () => {
    const storage = memoryStorage();
    const before = setup({ storage });
    before.driver.reportException(report("SH-1"), "form");
    const exceptionBefore = before.store.getSnapshot().exceptions["EX-3100"];
    const taskBefore = before.store.getSnapshot().agentTasks["TK-6001"];

    const after = setup({ storage }); // a fresh store replays the persisted events over the seed
    const s = after.store.getSnapshot();
    expect(s.exceptions["EX-3100"]).toEqual(exceptionBefore);
    expect(s.agentTasks["TK-6001"]).toEqual(taskBefore);
    expect(selectDriverDerived(s).exceptions[0]).toMatchObject({ operationsExceptionId: "EX-3100", agentTaskId: "TK-6001" });
    expect(selectAgentTasksForException(s, "EX-3100").map((t) => t.id)).toEqual(["TK-6001"]);

    // The same category merges into the restored exception; a new category gets the next free IDs.
    expect(after.driver.reportException(report("SH-1"), "form").operationsExceptionId).toBe("EX-3100");
    const next = after.driver.reportException(report("SH-1", "weather-delay"), "form");
    expect([next.operationsExceptionId, next.agentTaskId]).toEqual(["EX-3101", "TK-6002"]);
  });
});

describe("cross-portal visibility", () => {
  const shipmentId = driverAssignments[0].id;

  function realSession() {
    return setup({ seed: createSeedState });
  }

  it("shows the driver's exception and task in the Operations and Agent Command Center lists", () => {
    const { store, driver } = realSession();
    const seedExceptions = getExceptions("all").items;
    const seedTasks = getAgentTasks({}).items;
    expect(liveExceptions(seedExceptions, store.getSnapshot())).toBe(seedExceptions); // untouched: unchanged
    expect(liveAgentTasks(seedTasks, store.getSnapshot())).toBe(seedTasks);

    const rec = driver.reportException(report(shipmentId), "chat");
    const s = store.getSnapshot();
    const exceptions = liveExceptions(seedExceptions, s);
    const tasks = liveAgentTasks(seedTasks, s);

    expect(exceptions).toHaveLength(seedExceptions.length + 1);
    expect(tasks).toHaveLength(seedTasks.length + 1);
    const ex = exceptions.find((e) => e.id === rec.operationsExceptionId)!;
    const task = tasks.find((t) => t.id === rec.agentTaskId)!;
    expect(ex.shipmentId).toBe(shipmentId);
    expect(task).toMatchObject({ exceptionId: ex.id, shipmentId, facilityId: ex.facilityId, agentId: "AGT-106" });
    // Operations and Agent Command Center read the same underlying record.
    expect(task).toBe(s.agentTasks[task.id]);
    expect(ex).toBe(s.exceptions[ex.id]);
    // Newest first, like the seeded list.
    expect(exceptions[0].id).toBe(ex.id);
    expect(tasks[0].id).toBe(task.id);
  });

  it("applies the facility scope to generated records", () => {
    const { store, driver } = realSession();
    const rec = driver.reportException(report(shipmentId), "form");
    const s = store.getSnapshot();
    const facilityId = s.exceptions[rec.operationsExceptionId!].facilityId;
    const other = Object.keys(s.facilities).find((f) => f !== facilityId)!;
    expect(liveExceptions([], s, facilityId).map((e) => e.id)).toContain(rec.operationsExceptionId);
    expect(liveExceptions([], s, other).map((e) => e.id)).not.toContain(rec.operationsExceptionId);
    expect(liveAgentTasks([], s, facilityId).map((t) => t.id)).toContain(rec.agentTaskId);
    expect(liveAgentTasks([], s, other).map((t) => t.id)).not.toContain(rec.agentTaskId);
  });

  it("builds working detail views for the generated exception and task", () => {
    const { store, driver } = realSession();
    const rec = driver.reportException(report(shipmentId), "form");
    const s = store.getSnapshot();
    const ex = s.exceptions[rec.operationsExceptionId!];
    const task = s.agentTasks[rec.agentTaskId!];
    const shipment = s.shipments[shipmentId];

    const exDetail = buildGeneratedExceptionDetail(ex, shipment, selectDriverDerived(s).exceptions.filter((r) => r.operationsExceptionId === ex.id));
    expect(exDetail).toMatchObject({ id: ex.id, shipmentId, carrier: shipment.carrier, facilityId: ex.facilityId });
    expect(exDetail.shipment.id).toBe(shipmentId);
    expect(exDetail.timeline.length).toBeGreaterThan(0);
    expect(exDetail.evidence.observations[0]).toContain("Engine overheated");

    const taskDetail = buildGeneratedTaskDetail(task, ex, shipment)!;
    expect(taskDetail).toMatchObject({ id: task.id, agentId: "AGT-106", exceptionId: ex.id, shipmentId });
    expect(taskDetail.agent.name).toBe("Exception Resolution Agent");
    expect(taskDetail.exception?.id).toBe(ex.id);
    expect(taskDetail.events.map((e) => e.kind)).toEqual(["created", "assigned"]);
    expect(taskDetail.toolCalls).toEqual([]);
  });
});
