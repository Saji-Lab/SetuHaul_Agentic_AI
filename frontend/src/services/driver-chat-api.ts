import { apiFetch } from "@/lib/api/client";

export interface ChatShipment {
  shipment_id: string;
  order_reference: string | null;
  origin_city: string | null;
  destination_facility_id: string | null;
  current_status: string;
  latest_eta_ts: string | null;
}

export interface ApiChatMessage {
  chat_message_id: string | number;
  thread_id: string;
  sender_type: string; // "DRIVER" | "AGENT" | ...
  message_text: string;
  message_ts: string;
}

export interface SendResult {
  duplicate: boolean;
  driver_message: ApiChatMessage | null;
  agent_status: "completed" | "unavailable" | "already_processed" | "not_reprocessed";
  agent_message: ApiChatMessage | null;
  agent_error?: string;
}

// Live backend adapter for shipment-specific Driver Chat. Authenticated with the real Cognito access token.
export const driverChatApi = {
  listShipments: () => apiFetch<{ data: ChatShipment[] }>("/driver/chat/shipments").then((r) => r.data),
  openConversation: (shipmentId: string) =>
    apiFetch<{ conversation: { thread_id: string } }>(`/driver/chat/shipments/${encodeURIComponent(shipmentId)}/conversation`, {
      method: "POST",
    }).then((r) => r.conversation.thread_id),
  getMessages: (threadId: string) =>
    apiFetch<{ data: ApiChatMessage[] }>(`/driver/chat/conversations/${encodeURIComponent(threadId)}/messages`).then((r) => r.data),
  sendMessage: (threadId: string, messageText: string, externalMessageId: string) =>
    apiFetch<SendResult>(`/driver/chat/conversations/${encodeURIComponent(threadId)}/messages`, {
      method: "POST",
      body: { message_text: messageText, external_message_id: externalMessageId },
    }),
};
