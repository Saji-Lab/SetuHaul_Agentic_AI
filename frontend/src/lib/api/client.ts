"use client";

import { getAccessToken, signOut } from "./cognito-auth";

// Browser calls go through the Next.js rewrite `/backend-api/*` -> NEXT_PUBLIC_API_BASE_URL (the backend has no CORS).
const BASE = "/backend-api";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
  get unauthenticated() { return this.status === 401; }
}

export async function apiFetch<T>(path: string, init: { method?: "GET" | "POST"; body?: unknown } = {}): Promise<T> {
  const token = getAccessToken();
  if (!token) throw new ApiError(401, "Not signed in.");
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "The SetuHaul service could not be reached.");
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { detail?: unknown } | null;
    if (res.status === 401) signOut();
    const detail = typeof data?.detail === "string" ? data.detail : `Request failed (${res.status}).`;
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}
