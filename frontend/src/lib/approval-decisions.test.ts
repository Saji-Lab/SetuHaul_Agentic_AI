import { beforeEach, describe, expect, it } from "vitest";
import { approvalRecords } from "@/services/mocks/mock-exception-approval";
import { demoStore } from "./demo-store";
import { applyOverride, canDecide, recordDecision, type DecisionOverrides } from "./approval-decisions";
import { selectDecidedApprovals } from "@/domain/selectors/approvals";
import { createSeedState } from "@/services/mocks/mock-domain-state";

const pending = () => approvalRecords.find((a) => a.status === "pending")!;
const overrides = () => selectDecidedApprovals(demoStore.getSnapshot(), createSeedState()) as DecisionOverrides;

beforeEach(() => demoStore.reset());

describe("approval-decisions compatibility facade", () => {
  it("starts with no overrides and keeps the original canDecide rules", () => {
    expect(overrides()).toEqual({});
    expect(canDecide("pending", "approve")).toBe(true);
    expect(canDecide("pending", "execute")).toBe(false);
    expect(canDecide("approved", "execute")).toBe(true);
    expect(canDecide("rejected", "approve")).toBe(false);
  });

  it("approve then execute through the shared store; overrides apply to the original record", () => {
    const record = pending();
    expect(recordDecision(record, "approve")).toBe(true);
    expect(applyOverride(record, overrides()).status).toBe("approved");
    expect(recordDecision(record, "approve")).toBe(false); // duplicate
    expect(recordDecision(record, "execute")).toBe(true);
    expect(applyOverride(record, overrides()).status).toBe("executed");
  });

  it("records a trimmed rejection reason and blocks further decisions", () => {
    const record = pending();
    expect(recordDecision(record, "reject", "  late carrier ")).toBe(true);
    const live = applyOverride(record, overrides());
    expect(live).toMatchObject({ status: "rejected", decisionReason: "late carrier" });
    expect(live.decidedAt).toBeTruthy();
    expect(recordDecision(record, "approve")).toBe(false);
  });

  it("keeps the overrides reference stable between changes and resets to the seed", () => {
    expect(overrides()).toBe(overrides());
    recordDecision(pending(), "approve");
    expect(Object.keys(overrides())).toHaveLength(1);
    demoStore.reset();
    expect(overrides()).toEqual({});
  });
});
