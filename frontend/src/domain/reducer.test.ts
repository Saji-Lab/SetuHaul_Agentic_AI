import { describe, expect, it } from "vitest";
import { reduceDomainState } from "./reducer";
import { selectCausalChain, selectEffectsOf } from "./selectors";
import { fixtureState, makeEvent, T0 } from "./test-fixtures";
import type { DomainState } from "./state";

function applied(state: DomainState, event: ReturnType<typeof makeEvent>) {
  const r = reduceDomainState(state, event);
  if (r.status !== "applied") throw new Error(`expected applied, got ${r.rejection.code}: ${r.rejection.message}`);
  return r.state;
}

describe("seed state", () => {
  it("indexes every collection and starts with no activity", () => {
    const s = fixtureState();
    expect(Object.keys(s.shipments)).toEqual(["SH-1", "SH-2", "SH-3", "SH-4"]);
    expect(Object.keys(s.approvals)).toEqual(["AP-1", "AP-2"]);
    expect(Object.keys(s.drivers)).toHaveLength(2);
    expect(Object.keys(s.carriers)).toHaveLength(2);
    expect(Object.keys(s.vehicles)).toHaveLength(2);
    expect(Object.keys(s.facilities)).toHaveLength(1);
    expect(Object.keys(s.exceptions)).toHaveLength(1);
    expect(Object.keys(s.appointments)).toHaveLength(1);
    expect(Object.keys(s.docks)).toHaveLength(2);
    expect(Object.keys(s.agentTasks)).toHaveLength(1);
    expect(s.recommendations["REC-1"].status).toBe("proposed");
    expect(s.activity).toEqual([]);
    expect(s.processedEventIds).toEqual({});
    expect(s.seededAt).toBe(T0);
  });
});

describe("approval.decided", () => {
  it("approves a pending approval immutably and logs activity", () => {
    const before = fixtureState();
    const frozen = JSON.stringify(before);
    const event = makeEvent({ type: "approval.decided", entityId: "AP-1", payload: { decision: "approve" } }, { id: "e1", at: "2026-11-23T12:05:00" });
    const after = applied(before, event);
    expect(after.approvals["AP-1"]).toMatchObject({ status: "approved", decidedAt: "2026-11-23T12:05:00" });
    expect(before.approvals["AP-1"].status).toBe("pending");
    expect(JSON.stringify(before)).toBe(frozen);
    expect(after.approvals["AP-2"]).toBe(before.approvals["AP-2"]); // untouched entities keep identity
    expect(after.processedEventIds).toEqual({ e1: true });
    expect(after.activity[0]).toMatchObject({ id: "e1", type: "approval.decided", entityId: "AP-1", causedBy: null });
  });

  it("records a trimmed rejection reason and executes an approved request", () => {
    let s = applied(fixtureState(), makeEvent({ type: "approval.decided", entityId: "AP-1", payload: { decision: "reject", reason: "  too risky " } }));
    expect(s.approvals["AP-1"]).toMatchObject({ status: "rejected", decisionReason: "too risky" });
    s = applied(s, makeEvent({ type: "approval.decided", entityId: "AP-2", payload: { decision: "execute" } }));
    expect(s.approvals["AP-2"].status).toBe("executed");
  });

  it("rejects invalid transitions with a typed reason and leaves state untouched", () => {
    const s = fixtureState();
    const cases = [
      { id: "AP-2", decision: "approve" as const }, // already approved
      { id: "AP-1", decision: "execute" as const }, // pending cannot be executed
    ];
    for (const c of cases) {
      const r = reduceDomainState(s, makeEvent({ type: "approval.decided", entityId: c.id, payload: { decision: c.decision } }));
      expect(r.status).toBe("rejected");
      if (r.status === "rejected") expect(r.rejection.code).toBe("invalid-transition");
      expect(r.state).toBe(s);
    }
    const missing = reduceDomainState(s, makeEvent({ type: "approval.decided", entityId: "AP-404", payload: { decision: "approve" } }));
    expect(missing.status === "rejected" && missing.rejection.code).toBe("unknown-entity");
  });

  it("rejects a second decision on the same approval", () => {
    const once = applied(fixtureState(), makeEvent({ type: "approval.decided", entityId: "AP-1", payload: { decision: "approve" } }));
    const twice = reduceDomainState(once, makeEvent({ type: "approval.decided", entityId: "AP-1", payload: { decision: "reject" } }));
    expect(twice.status === "rejected" && twice.rejection.code).toBe("invalid-transition");
  });
});

describe("duplicate events", () => {
  it("returns the same state reference for a repeated event ID", () => {
    const first = applied(fixtureState(), makeEvent({ type: "shipment.eta.updated", entityId: "SH-1", payload: { eta: "2026-11-23T17:00:00", reason: "Traffic" } }, { id: "dup" }));
    const again = reduceDomainState(first, makeEvent({ type: "shipment.eta.updated", entityId: "SH-1", payload: { eta: "2026-11-23T19:00:00", reason: "Other" } }, { id: "dup" }));
    expect(again.status).toBe("rejected");
    expect(again.state).toBe(first);
    if (again.status === "rejected") expect(again.rejection.code).toBe("duplicate-event");
    expect(first.shipments["SH-1"].eta).toBe("2026-11-23T17:00:00");
  });
});

describe("delivered shipment protection", () => {
  const delivered = (type: "shipment.eta.updated" | "shipment.milestone.advanced" | "dock.assigned" | "vehicle.assigned") => {
    const inputs = {
      "shipment.eta.updated": { type, entityId: "SH-2", payload: { eta: "2026-11-24T00:00:00", reason: "x" } },
      "shipment.milestone.advanced": { type, entityId: "SH-2", payload: { from: "delivery-completed", to: "assigned" } },
      "dock.assigned": { type, entityId: "D-1", payload: { assignment: { shipmentId: "SH-2", vehicleId: "V-1", carrier: "Acme" } } },
      "vehicle.assigned": { type, entityId: "V-1", payload: { shipmentId: "SH-2" } },
    } as const;
    return reduceDomainState(fixtureState(), makeEvent(inputs[type] as never));
  };

  it.each(["shipment.eta.updated", "shipment.milestone.advanced", "dock.assigned", "vehicle.assigned"] as const)("%s cannot touch a delivered shipment", (type) => {
    const r = delivered(type);
    expect(r.status).toBe("rejected");
    if (r.status === "rejected") expect(r.rejection.code).toBe("entity-immutable");
  });

  it("completing the last milestone delivers the shipment and then freezes it", () => {
    let s = applied(fixtureState(), makeEvent({ type: "shipment.milestone.advanced", entityId: "SH-4", payload: { from: "arrived-destination", to: "delivery-completed" } }, { at: "2026-11-23T12:30:00" }));
    expect(s.shipments["SH-4"]).toMatchObject({ status: "delivered", milestone: "delivery-completed", actualEta: "2026-11-23T12:30:00" });
    const r = reduceDomainState(s, makeEvent({ type: "shipment.eta.updated", entityId: "SH-4", payload: { eta: "2026-11-24T00:00:00", reason: "x" } }));
    expect(r.status === "rejected" && r.rejection.code).toBe("entity-immutable");
    s = r.state;
    expect(s.shipments["SH-4"].eta).toBe("2026-11-23T18:00:00");
  });
});

describe("causal linkage", () => {
  it("accepts an event caused by a processed event and exposes the chain", () => {
    let s = applied(fixtureState(), makeEvent({ type: "approval.decided", entityId: "AP-1", payload: { decision: "approve" } }, { id: "root" }));
    s = applied(s, makeEvent({ type: "exception.updated", entityId: "EX-1", causedBy: "root", payload: { status: "resolved" } }, { id: "child" }));
    s = applied(s, makeEvent({ type: "shipment.eta.updated", entityId: "SH-1", causedBy: "child", payload: { eta: "2026-11-23T17:30:00", reason: "Rerouted" } }, { id: "leaf" }));
    expect(selectCausalChain(s, "leaf").map((a) => a.id)).toEqual(["root", "child", "leaf"]);
    expect(selectEffectsOf(s, "root").map((a) => a.id)).toEqual(["child"]);
  });

  it("rejects an event whose cause has not been processed", () => {
    const s = fixtureState();
    const r = reduceDomainState(s, makeEvent({ type: "approval.decided", entityId: "AP-1", causedBy: "ghost", payload: { decision: "approve" } }));
    expect(r.status === "rejected" && r.rejection.code).toBe("unknown-cause");
    expect(r.state).toBe(s);
  });
});

describe("other domains", () => {
  it("validates milestone order", () => {
    const skip = reduceDomainState(fixtureState(), makeEvent({ type: "shipment.milestone.advanced", entityId: "SH-1", payload: { from: "in-transit", to: "delivery-completed" } }));
    expect(skip.status === "rejected" && skip.rejection.code).toBe("invalid-transition");
    const noDriver = reduceDomainState(fixtureState(), makeEvent({ type: "shipment.milestone.advanced", entityId: "SH-3", payload: { from: "assigned", to: "arrived-pickup" } }));
    expect(noDriver.status === "rejected" && noDriver.rejection.code).toBe("invalid-transition");
  });

  it("creates and updates exceptions", () => {
    const ex = { ...fixtureState().exceptions["EX-1"], id: "EX-2", approvalId: null };
    let s = applied(fixtureState(), makeEvent({ type: "exception.created", entityId: "EX-2", payload: { exception: ex } }));
    expect(s.exceptions["EX-2"].status).toBe("open");
    s = applied(s, makeEvent({ type: "exception.updated", entityId: "EX-2", payload: { status: "closed" } }));
    const r = reduceDomainState(s, makeEvent({ type: "exception.updated", entityId: "EX-2", payload: { owner: "me" } }));
    expect(r.status === "rejected" && r.rejection.code).toBe("entity-immutable");
  });

  it("decides appointments once", () => {
    const s = applied(fixtureState(), makeEvent({ type: "appointment.changed", entityId: "APT-1", payload: { status: "approved" } }));
    expect(s.appointments["APT-1"]).toMatchObject({ status: "approved", confirmedSlot: { start: "09:00" } });
    const again = reduceDomainState(s, makeEvent({ type: "appointment.changed", entityId: "APT-1", payload: { status: "rejected" } }));
    expect(again.status === "rejected" && again.rejection.code).toBe("invalid-transition");
  });

  it("assigns and releases docks and vehicles", () => {
    let s = applied(fixtureState(), makeEvent({ type: "dock.assigned", entityId: "D-1", payload: { assignment: { shipmentId: "SH-1", vehicleId: "V-1", carrier: "Acme" }, scheduledArrival: "2026-11-23T14:00:00" } }));
    expect(s.docks["D-1"]).toMatchObject({ status: "reserved", scheduledArrival: "2026-11-23T14:00:00" });
    const busy = reduceDomainState(s, makeEvent({ type: "dock.assigned", entityId: "D-2", payload: { assignment: { shipmentId: "SH-1", vehicleId: "V-1", carrier: "Acme" } } }));
    expect(busy.status === "rejected" && busy.rejection.code).toBe("invalid-transition"); // maintenance
    s = applied(s, makeEvent({ type: "dock.assigned", entityId: "D-1", payload: { assignment: null } }));
    expect(s.docks["D-1"]).toMatchObject({ status: "available", assignment: null });

    s = applied(s, makeEvent({ type: "vehicle.assigned", entityId: "V-1", payload: { shipmentId: "SH-1" } }));
    expect(s.vehicles["V-1"]).toMatchObject({ status: "assigned", currentAssignment: { shipmentId: "SH-1" } });
    const maint = reduceDomainState(s, makeEvent({ type: "vehicle.assigned", entityId: "V-2", payload: { shipmentId: "SH-1" } }));
    expect(maint.status === "rejected" && maint.rejection.code).toBe("invalid-transition");
  });

  it("changes driver availability within hours-of-service limits", () => {
    const s = applied(fixtureState(), makeEvent({ type: "driver.availability.changed", entityId: "DRV-1", payload: { availability: "on-break" } }));
    expect(s.drivers["DRV-1"].availability).toBe("on-break");
    const noHours = reduceDomainState(s, makeEvent({ type: "driver.availability.changed", entityId: "DRV-2", payload: { availability: "available" } }));
    expect(noHours.status === "rejected" && noHours.rejection.code).toBe("invalid-transition");
  });

  it("decides recommendations once and walks agent tasks forward only", () => {
    let s = applied(fixtureState(), makeEvent({ type: "recommendation.decided", entityId: "REC-1", payload: { decision: "accepted" } }, { at: "2026-11-23T12:10:00" }));
    expect(s.recommendations["REC-1"]).toMatchObject({ status: "accepted", decidedAt: "2026-11-23T12:10:00" });
    const again = reduceDomainState(s, makeEvent({ type: "recommendation.decided", entityId: "REC-1", payload: { decision: "dismissed" } }));
    expect(again.status).toBe("rejected");

    s = applied(s, makeEvent({ type: "agent-task.updated", entityId: "TASK-1", payload: { status: "running" } }, { at: "2026-11-23T12:11:00" }));
    s = applied(s, makeEvent({ type: "agent-task.updated", entityId: "TASK-1", payload: { status: "completed", resultSummary: "Done" } }, { at: "2026-11-23T12:20:00" }));
    expect(s.agentTasks["TASK-1"]).toMatchObject({ status: "completed", startedAt: "2026-11-23T12:11:00", completedAt: "2026-11-23T12:20:00", resultSummary: "Done" });
    const back = reduceDomainState(s, makeEvent({ type: "agent-task.updated", entityId: "TASK-1", payload: { status: "running" } }));
    expect(back.status === "rejected" && back.rejection.code).toBe("entity-immutable");
  });

  it("rejects unknown event types without throwing", () => {
    const r = reduceDomainState(fixtureState(), { id: "x", type: "nope", entityId: "a", causedBy: null, at: T0, payload: {} } as never);
    expect(r.status === "rejected" && r.rejection.code).toBe("unknown-event-type");
  });
});
