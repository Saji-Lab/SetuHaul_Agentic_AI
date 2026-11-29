import { mockAnalyticsService } from "./mocks/analytics-service";

// The one place that decides which data source the analytics screens use.
// Replace with a real adapter when an analytics backend exists; none is assumed today.
export const analyticsService = mockAnalyticsService;
