import { AppShell } from "@/components/shared/app-shell";
import { operationsService } from "@/services/operations";

export default async function OperationsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [facilities, user] = await Promise.all([
    operationsService.getFacilities(),
    operationsService.getCurrentUser(),
  ]);

  return (
    <AppShell facilities={facilities} user={user}>
      {children}
    </AppShell>
  );
}
