"use client";

import { type QueryKey, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

export type Json = Record<string, unknown>;

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly params: Record<string, string | number> = {}, readonly fields: { field: string; reason: string }[] = []) {
    super(code);
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const { method = "GET", body, form } = options;
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      headers: { "X-LifeOrbit": "1", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new ApiError(0, "offline");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error ?? { code: "unexpected" };
    throw new ApiError(res.status, e.code, e.params ?? {}, e.params?.fields ?? []);
  }
  return data as T;
}

export function useApi<T>(path: string | null, options: { refetchInterval?: number | false | ((data: T | undefined) => number | false) } = {}) {
  const { refetchInterval } = options;
  return useQuery<T, ApiError>({
    queryKey: [path],
    queryFn: () => api<T>(path!),
    enabled: path !== null,
    refetchInterval: typeof refetchInterval === "function" ? (q) => refetchInterval(q.state.data as T | undefined) : refetchInterval,
  });
}

/** Turns an error code into a sentence in the current language. */
export function useErrorText() {
  const t = useTranslations("errors");
  return (e: unknown) => {
    if (!(e instanceof ApiError)) return t("unexpected");
    const reason = e.fields.find((f) => f.reason && t.has(f.reason as never))?.reason;
    if (reason) return t(reason as never);
    return t.has(e.code as never) ? t(e.code as never, e.params as never) : t("unexpected");
  };
}

/** Sends a change, then refreshes everything on screen, because one entry can affect many figures. */
export function useSend<V = void, R = unknown>(
  make: (v: V) => { path: string; method?: string; body?: unknown; form?: FormData },
  options: { done?: string; onSuccess?: (r: R, v: V) => void; onError?: (e: ApiError) => void; quiet?: boolean; keep?: boolean } = {},
) {
  const client = useQueryClient();
  const text = useErrorText();
  return useMutation<R, ApiError, V>({
    mutationFn: (v) => {
      const { path, method = "POST", body, form } = make(v);
      return api<R>(path, { method, body: form ? undefined : method === "DELETE" ? undefined : (body ?? {}), form });
    },
    onSuccess: async (r, v) => {
      if (!options.keep) await client.invalidateQueries();
      if (options.done) toast.success(options.done);
      options.onSuccess?.(r, v);
    },
    onError: (e) => {
      if (options.onError) options.onError(e);
      else if (!options.quiet) toast.error(text(e));
    },
  });
}

export type { QueryKey };
