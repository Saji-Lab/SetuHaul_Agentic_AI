// Illustrative mock data only. Nothing here reflects a real backend.
import type {
  ApprovalSummary,
  Facility,
  Kpi,
  OperationalException,
  Shipment,
  StatusCount,
  UserIdentity,
} from "@/types/operations";

export const facilities: Facility[] = [
  { id: "all", name: "All facilities", code: "ALL", location: "Network-wide" },
  { id: "chi-01", name: "Chicago Cross-Dock", code: "CHI-01", location: "Chicago, IL" },
  { id: "dal-02", name: "Dallas Distribution Center", code: "DAL-02", location: "Dallas, TX" },
  { id: "atl-03", name: "Atlanta Fulfillment Hub", code: "ATL-03", location: "Atlanta, GA" },
  { id: "lax-04", name: "Los Angeles Port Terminal", code: "LAX-04", location: "Los Angeles, CA" },
];

export const currentUser: UserIdentity = {
  name: "Priya Raman",
  role: "Operations Manager",
  email: "priya.raman@setuhaul.example",
  initials: "PR",
};

// Active = in transit + delayed + scheduled = 164 + 18 + 66 = 248.
export const statusDistribution: StatusCount[] = [
  { status: "in-transit", count: 164 },
  { status: "scheduled", count: 66 },
  { status: "delayed", count: 18 },
  { status: "delivered", count: 197 }, // delivered in the last 24 hours
];

export const kpis: Kpi[] = [
  {
    id: "active",
    title: "Active Shipments",
    value: "248",
    caption: "In transit, delayed or scheduled",
    trend: "+12 vs. yesterday",
    tone: "blue",
  },
  {
    id: "on-time",
    title: "On-Time Delivery",
    value: "94.2%",
    caption: "Rolling 7-day delivery performance",
    trend: "+0.6 pts vs. last week",
    tone: "teal",
  },
  {
    id: "delayed",
    title: "Delayed Shipments",
    value: "18",
    caption: "Past ETA or projected to miss window",
    trend: "+3 vs. yesterday",
    tone: "amber",
  },
  {
    id: "exceptions",
    title: "Pending Exceptions",
    value: "12",
    caption: "Awaiting triage or resolution",
    trend: "4 high severity",
    tone: "red",
  },
];

export const shipments: Shipment[] = [
  {
    id: "SH-48213",
    origin: "Chicago, IL",
    destination: "Columbus, OH",
    carrier: "Northline Freight",
    status: "in-transit",
    eta: "2026-11-23T16:40:00",
    exception: null,
  },
  {
    id: "SH-48207",
    origin: "Dallas, TX",
    destination: "Atlanta, GA",
    carrier: "Meridian Logistics",
    status: "delayed",
    eta: "2026-11-23T21:15:00",
    exception: { severity: "high", summary: "Weather delay on I-20" },
  },
  {
    id: "SH-48198",
    origin: "Los Angeles, CA",
    destination: "Phoenix, AZ",
    carrier: "Pacific Haul Co.",
    status: "in-transit",
    eta: "2026-11-24T09:00:00",
    exception: { severity: "low", summary: "Dock appointment rescheduled" },
  },
  {
    id: "SH-48190",
    origin: "Atlanta, GA",
    destination: "Charlotte, NC",
    carrier: "Southbound Carriers",
    status: "scheduled",
    eta: "2026-11-24T06:30:00",
    exception: null,
  },
  {
    id: "SH-48184",
    origin: "Houston, TX",
    destination: "New Orleans, LA",
    carrier: "Gulf Coast Transport",
    status: "delayed",
    eta: "2026-11-23T18:20:00",
    exception: { severity: "medium", summary: "Driver hours-of-service limit" },
  },
  {
    id: "SH-48172",
    origin: "Seattle, WA",
    destination: "Portland, OR",
    carrier: "Cascade Freightways",
    status: "delivered",
    eta: "2026-11-23T08:05:00",
    exception: null,
  },
  {
    id: "SH-48169",
    origin: "Memphis, TN",
    destination: "Nashville, TN",
    carrier: "Meridian Logistics",
    status: "in-transit",
    eta: "2026-11-23T14:50:00",
    exception: { severity: "low", summary: "Minor route deviation" },
  },
  {
    id: "SH-48155",
    origin: "Newark, NJ",
    destination: "Boston, MA",
    carrier: "Northline Freight",
    status: "in-transit",
    eta: "2026-11-23T19:35:00",
    exception: null,
  },
  {
    id: "SH-48148",
    origin: "Denver, CO",
    destination: "Salt Lake City, UT",
    carrier: "Summit Freight Lines",
    status: "delayed",
    eta: "2026-11-23T23:10:00",
    exception: { severity: "high", summary: "Temperature excursion (reefer unit)" },
  },
  {
    id: "SH-48141",
    origin: "Kansas City, MO",
    destination: "Omaha, NE",
    carrier: "Prairie Haulage",
    status: "scheduled",
    eta: "2026-11-25T07:45:00",
    exception: null,
  },
  {
    id: "SH-48133",
    origin: "Miami, FL",
    destination: "Orlando, FL",
    carrier: "Southbound Carriers",
    status: "delivered",
    eta: "2026-11-23T10:30:00",
    exception: { severity: "medium", summary: "Proof of delivery missing" },
  },
  {
    id: "SH-48126",
    origin: "Baltimore, MD",
    destination: "Pittsburgh, PA",
    carrier: "Keystone Transport",
    status: "scheduled",
    eta: "2026-11-24T13:20:00",
    exception: null,
  },
];


export const exceptions: OperationalException[] = [
  { id: "EX-3091", shipmentId: "SH-48148", type: "Temperature excursion", severity: "high", reportedAt: "2026-11-23T10:12:00" },
  { id: "EX-3088", shipmentId: "SH-48207", type: "Weather delay", severity: "high", reportedAt: "2026-11-23T09:41:00" },
  { id: "EX-3085", shipmentId: "SH-48184", type: "Driver hours-of-service limit", severity: "medium", reportedAt: "2026-11-23T08:55:00" },
  { id: "EX-3079", shipmentId: "SH-48133", type: "Missing proof of delivery", severity: "medium", reportedAt: "2026-11-23T07:30:00" },
  { id: "EX-3074", shipmentId: "SH-48198", type: "Dock appointment change", severity: "low", reportedAt: "2026-11-22T21:05:00" },
];

export const pendingExceptionCount = 12;

export const approvals: ApprovalSummary = {
  pendingCount: 7,
  items: [
    { id: "AP-1204", type: "Reroute request", shipmentId: "SH-48207", status: "awaiting-review" },
    { id: "AP-1201", type: "Carrier change", shipmentId: "SH-48184", status: "escalated" },
    { id: "AP-1198", type: "Detention charge", shipmentId: "SH-48148", status: "info-requested" },
    { id: "AP-1195", type: "Dock reschedule", shipmentId: "SH-48198", status: "awaiting-review" },
  ],
};
