"use client";

// Hooks that overlay the shared domain state on server-provided read-only data.
// On the server and during hydration the shared state is the seed, so output equals the input.
import { useMemo } from "react";
import { useDomainState } from "@/lib/demo-store";
import {
  liveAgentTasks,
  liveCarrierDashboard,
  liveCarrierDrivers,
  liveCarrierShipments,
  liveDetail,
  liveExceptions,
  liveInbound,
  liveSummaries,
} from "@/lib/live-shipments";
import { createSeedState } from "@/services/mocks/mock-domain-state";
import type { CarrierDashboardSnapshot, CarrierDriver, CarrierShipment } from "@/types/carrier";
import type {
  AgentTaskRecord,
  ExceptionRecord,
  FacilityScope,
  InboundShipment,
  ShipmentDetail,
  ShipmentSummary,
} from "@/types/operations";

/** Seed exceptions plus those created in this session (e.g. from a driver report). */
export function useLiveExceptions(seed: ExceptionRecord[], scope?: FacilityScope): ExceptionRecord[] {
  const state = useDomainState();
  return useMemo(() => liveExceptions(seed, state, scope), [seed, state, scope]);
}

/** Seed agent tasks plus those created in this session. */
export function useLiveAgentTasks(seed: AgentTaskRecord[], scope?: FacilityScope): AgentTaskRecord[] {
  const state = useDomainState();
  return useMemo(() => liveAgentTasks(seed, state, scope), [seed, state, scope]);
}

export function useLiveShipments(shipments: ShipmentSummary[]): ShipmentSummary[] {
  const state = useDomainState();
  return useMemo(() => liveSummaries(shipments, state), [shipments, state]);
}

export function useLiveShipmentDetail(detail: ShipmentDetail): ShipmentDetail {
  const state = useDomainState();
  return useMemo(() => liveDetail(detail, state, createSeedState()), [detail, state]);
}

export function useLiveInbound(items: InboundShipment[]): InboundShipment[] {
  const state = useDomainState();
  return useMemo(() => liveInbound(items, state), [items, state]);
}

export function useLiveCarrierShipments(shipments: CarrierShipment[]): CarrierShipment[] {
  const state = useDomainState();
  return useMemo(() => liveCarrierShipments(shipments, state), [shipments, state]);
}

export function useLiveCarrierDrivers(drivers: CarrierDriver[]): CarrierDriver[] {
  const state = useDomainState();
  return useMemo(() => liveCarrierDrivers(drivers, state), [drivers, state]);
}

export function useLiveCarrierDashboard(data: CarrierDashboardSnapshot): CarrierDashboardSnapshot {
  const state = useDomainState();
  return useMemo(() => liveCarrierDashboard(data, state), [data, state]);
}
