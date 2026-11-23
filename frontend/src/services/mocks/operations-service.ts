import type { OperationsService } from "@/types/operations";
import {
  approvals,
  currentUser,
  exceptions,
  facilities,
  kpis,
  pendingExceptionCount,
  shipments,
  statusDistribution,
} from "./mock-data";
import {
  getApprovalDetail,
  getApprovals,
  getExceptionDetail,
  getExceptions,
} from "./mock-exception-approval";
import {
  getAgentActivity,
  getAgentDetail,
  getAgentTaskDetail,
  getAgentTasks,
  getAgents,
} from "./mock-agent-operations";
import {
  getAppointmentRequests,
  getDockSnapshot,
  getFacilityOverview,
  getFleetSchedulingSnapshot,
} from "./mock-facility-ops";
import { MOCK_NOW, findShipmentDetail, inboundShipments, shipmentSummaries } from "./mock-shipment-ops";

/** In-memory adapter. Async to match what a network-backed adapter will look like. */
export const mockOperationsService: OperationsService = {
  async getDashboardSnapshot() {
    return {
      kpis,
      statusDistribution,
      shipments,
      exceptions,
      pendingExceptionCount,
      approvals,
    };
  },
  async getShipments() {
    return shipmentSummaries;
  },
  async getShipmentDetail(id) {
    return findShipmentDetail(id);
  },
  async getInboundSnapshot() {
    return { asOf: MOCK_NOW, items: inboundShipments };
  },
  async getFacilities() {
    return facilities;
  },
  async getFacilityOverview(facilityId) {
    return getFacilityOverview(facilityId);
  },
  async getDockSnapshot(facilityId) {
    return getDockSnapshot(facilityId);
  },
  async getFleetSchedulingSnapshot(facilityId) {
    return getFleetSchedulingSnapshot(facilityId);
  },
  async getAppointmentRequests(facilityId) {
    return getAppointmentRequests(facilityId);
  },
  async getExceptions(facilityId) {
    return getExceptions(facilityId);
  },
  async getExceptionDetail(id) {
    return getExceptionDetail(id);
  },
  async getApprovals(facilityId) {
    return getApprovals(facilityId);
  },
  async getApprovalDetail(id) {
    return getApprovalDetail(id);
  },
  async getAgents(facilityId) {
    return getAgents(facilityId);
  },
  async getAgentDetail(id, facilityId) {
    return getAgentDetail(id, facilityId);
  },
  async getAgentTasks(filters) {
    return getAgentTasks(filters);
  },
  async getAgentTaskDetail(id) {
    return getAgentTaskDetail(id);
  },
  async getAgentActivity(facilityId) {
    return getAgentActivity(facilityId);
  },
  async getCurrentUser() {
    return currentUser;
  },
};
