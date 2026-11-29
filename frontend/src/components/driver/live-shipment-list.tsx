"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { signOut } from "@/lib/api/cognito-auth";
import { driverChatApi, type ChatShipment } from "@/services/driver-chat-api";
import { bigSecondaryClass } from "./driver-ui";

// Live shipments for the signed-in driver, straight from the backend (the same list the chat uses).
export function LiveShipmentList() {
  const router = useRouter();
  const [items, setItems] = useState<ChatShipment[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await driverChatApi.listShipments());
    } catch (e) {
      if (e instanceof ApiError && e.unauthenticated) {
        signOut();
        router.replace("/driver/login");
        return;
      }
      setError(e instanceof ApiError && e.status === 0 ? "The SetuHaul service is unavailable. Check that the backend is running, then retry." : e instanceof ApiError ? e.message : "Could not load shipments.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <section className="space-y-4" aria-label="Your shipments">
      <h1 className="text-2xl font-semibold tracking-tight">Your shipments</h1>
      {error && (
        <div role="alert" className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p className="flex items-center gap-2 font-semibold"><TriangleAlert className="size-4" aria-hidden /> {error}</p>
          <button type="button" onClick={() => void load()} className={bigSecondaryClass}>
            <RefreshCw className="size-4" aria-hidden /> Retry
          </button>
        </div>
      )}
      {!error && items === null && <p role="status" className="text-muted-foreground">Loading shipments…</p>}
      {items?.length === 0 && <p className="rounded-xl border border-border bg-card p-4 text-muted-foreground">You have no eligible shipments right now.</p>}
      <ul className="space-y-3">
        {items?.map((s) => (
          <li key={s.shipment_id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <p className="font-semibold">{s.shipment_id}{s.order_reference ? ` · ${s.order_reference}` : ""}</p>
            <p className="text-sm text-muted-foreground">
              {s.origin_city && <>From {s.origin_city}</>}
              {s.destination_facility_id && <> · to {s.destination_facility_id}</>}
              {" · "}{s.current_status.replace(/_/g, " ").toLowerCase()}
            </p>
          </li>
        ))}
      </ul>
      <Link href="/driver/chat" className={bigSecondaryClass}>Open AI assistant</Link>
    </section>
  );
}
