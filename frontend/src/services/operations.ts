import { mockOperationsService } from "./mocks/operations-service";

// The one place that decides which data source the app uses.
// Replace with a FastAPI-backed adapter when the integration phase begins.
export const operationsService = mockOperationsService;
