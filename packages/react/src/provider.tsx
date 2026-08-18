"use client";

import { upload } from "@vercel/blob/client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { RequestDetails, WishRequest } from "@feedbackbox/core";
import type {
  CreateWishPayload,
  CreateWishResponse,
  FeedbackBoxClient,
  FeedbackBoxProviderProps,
} from "./types";

const FeedbackBoxContext = createContext<FeedbackBoxClient | null>(null);

function errorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === "object" && "message" in payload) {
    return String((payload as { message: unknown }).message);
  }
  return `Feedback Box request failed (${status}).`;
}

export function FeedbackBoxProvider({
  children,
  token,
  apiBase = "",
  productName,
  brandName = "Wish",
  context,
}: FeedbackBoxProviderProps) {
  const client = useMemo<FeedbackBoxClient>(() => {
    const headers = (extra?: HeadersInit): HeadersInit => ({
      Authorization: `Bearer ${token}`,
      ...extra,
    });
    const request = async <T,>(
      path: string,
      init?: RequestInit,
    ): Promise<T> => {
      const response = await fetch(`${apiBase}${path}`, {
        ...init,
        headers: headers(init?.headers),
        cache: "no-store",
      });
      const payload = (await response.json()) as unknown;
      if (!response.ok) throw new Error(errorMessage(payload, response.status));
      return payload as T;
    };
    return {
      productName,
      brandName,
      context: () => (typeof context === "function" ? context() : context),
      async list() {
        const result = await request<{ wishes: WishRequest[] }>("/v1/requests");
        return result.wishes;
      },
      get(requestId) {
        return request<RequestDetails>(`/v1/requests/${requestId}`);
      },
      create(payload: CreateWishPayload) {
        return request<CreateWishResponse>("/v1/requests", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify(payload),
        });
      },
      async message(requestId, message) {
        await request(`/v1/requests/${requestId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message }),
        });
        return request<RequestDetails>(`/v1/requests/${requestId}`);
      },
      async confirm(requestId, contractId) {
        const result = await request<{ details?: RequestDetails }>(
          `/v1/requests/${requestId}/confirm`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contractId }),
          },
        );
        return (
          result.details ?? request<RequestDetails>(`/v1/requests/${requestId}`)
        );
      },
      async previewDecision(requestId, decision, note) {
        const result = await request<{ wish: WishRequest }>(
          `/v1/requests/${requestId}/preview-decision`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ decision, note }),
          },
        );
        return result.wish;
      },
      async uploadCapture(blob) {
        if (process.env.NEXT_PUBLIC_FEEDBACKBOX_DEMO_MODE !== "false") {
          const result = await request<{ attachmentId: string }>(
            "/v1/attachments/upload",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: "{}",
            },
          );
          return result.attachmentId;
        }
        const { pathname } = await request<{ pathname: string }>(
          "/v1/attachments/upload",
          { method: "GET" },
        );
        const result = await upload(pathname, blob, {
          access: "private",
          handleUploadUrl: `${apiBase}/v1/attachments/upload`,
          headers: { Authorization: `Bearer ${token}` },
          contentType: "image/png",
        });
        return result.pathname;
      },
    };
  }, [apiBase, brandName, context, productName, token]);

  return (
    <FeedbackBoxContext.Provider value={client}>
      {children as ReactNode}
    </FeedbackBoxContext.Provider>
  );
}

export function useFeedbackBox(): FeedbackBoxClient {
  const value = useContext(FeedbackBoxContext);
  if (!value)
    throw new Error("Feedback Box components require FeedbackBoxProvider.");
  return value;
}
