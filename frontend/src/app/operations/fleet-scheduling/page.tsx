import { redirect } from "next/navigation";

// Legacy placeholder route from earlier phases; the screen now lives under /operations/fleet/scheduling.
export default function LegacyFleetSchedulingRoute() {
  redirect("/operations/fleet/scheduling");
}
