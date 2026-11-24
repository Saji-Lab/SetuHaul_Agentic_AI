"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, UserRound } from "lucide-react";
import { driverSession, useDriverSession, useSessionReady } from "@/lib/driver-session";
import { FormField, SimulatedNotice, bigInputClass, bigPrimaryClass, bigSecondaryClass } from "./driver-ui";

const MIN_PASSWORD = 4;
const DEMO_PASSWORD = "demo-only";

interface Errors {
  id?: string;
  password?: string;
  form?: string;
}

export function DriverLoginForm({
  demoDriverId,
  demoDriverName,
  baseNow,
}: {
  demoDriverId: string;
  demoDriverName: string;
  baseNow: string;
}) {
  const router = useRouter();
  const ready = useSessionReady();
  const { signedIn } = useDriverSession();
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  // Someone who already has a demo session goes straight to the dashboard.
  useEffect(() => {
    if (ready && signedIn) router.replace("/driver/dashboard");
  }, [ready, signedIn, router]);

  const validate = (): Errors => {
    const next: Errors = {};
    if (!id.trim()) next.id = "Enter your driver ID.";
    if (!password) next.password = "Enter your password.";
    else if (password.length < MIN_PASSWORD) next.password = `Password must be at least ${MIN_PASSWORD} characters.`;
    if (!next.id && id.trim().toUpperCase() !== demoDriverId) {
      next.form = `That driver ID isn't in the demo. Use ${demoDriverId}.`;
    }
    return next;
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSubmitting(true);
    driverSession.signIn(baseNow);
    router.push("/driver/dashboard");
  };

  const fillDemo = () => {
    setId(demoDriverId);
    setPassword(DEMO_PASSWORD);
    setErrors({});
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
      <h1 className="text-2xl font-semibold tracking-tight">Driver sign-in</h1>
      <p className="mt-1 text-base text-muted-foreground">Sign in to see your loads for today.</p>

      <div className="mt-4">
        <SimulatedNotice>
          <strong>Demo mode.</strong> There is no real authentication. Use the demo identity below ({demoDriverName},{" "}
          <span className="font-mono">{demoDriverId}</span>) with any password of {MIN_PASSWORD}+ characters.
        </SimulatedNotice>
      </div>

      <form onSubmit={submit} noValidate className="mt-5 space-y-5">
        {errors.form && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-red-900">
            {errors.form}
          </p>
        )}
        <FormField label="Driver ID" htmlFor="driver-id" error={errors.id}>
          <input
            id="driver-id"
            name="driverId"
            value={id}
            onChange={(e) => setId(e.target.value)}
            autoComplete="username"
            autoCapitalize="characters"
            placeholder={demoDriverId}
            aria-invalid={Boolean(errors.id || errors.form)}
            aria-describedby={errors.id ? "driver-id-error" : undefined}
            className={bigInputClass}
          />
        </FormField>
        <FormField label="Password" htmlFor="driver-password" error={errors.password}>
          <input
            id="driver-password"
            name="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "driver-password-error" : undefined}
            className={bigInputClass}
          />
        </FormField>
        <button type="submit" disabled={submitting} className={`${bigPrimaryClass} w-full`}>
          <LogIn className="size-5" aria-hidden /> {submitting ? "Signing in…" : "Sign in"}
        </button>
        <button type="button" onClick={fillDemo} className={`${bigSecondaryClass} w-full`}>
          <UserRound className="size-5" aria-hidden /> Fill in demo identity
        </button>
      </form>
    </div>
  );
}
