import { Construction } from "lucide-react";

export function PlaceholderPage({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      <div className="mt-8 flex flex-col items-center rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
        <span className="flex size-11 items-center justify-center rounded-full bg-accent text-sidebar-primary">
          <Construction className="size-5" />
        </span>
        <p className="mt-4 font-medium">Not yet implemented</p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          This module is planned for a later phase of the SetuHaul Control Tower.
        </p>
      </div>
    </div>
  );
}
