import type {
  RecentEvent,
  RequestDetails,
  SelectedElementMetadata,
  WishRequest,
} from "@feedbackbox/core";

export interface FeedbackBoxHostContext {
  route: string;
  appVersion: string;
  language: string;
  plan: string;
  recentEvents?: RecentEvent[];
}

export interface FeedbackBoxProviderProps {
  children: React.ReactNode;
  token: string;
  apiBase?: string;
  productName: string;
  brandName?: string;
  context: FeedbackBoxHostContext | (() => FeedbackBoxHostContext);
}

export interface CreateWishPayload extends FeedbackBoxHostContext {
  prompt: string;
  selectedElement?: SelectedElementMetadata;
  attachmentIds: string[];
}

export interface CreateWishResponse {
  request: WishRequest;
  followUpQuestions: string[];
  remainingToday: number;
}

export interface FeedbackBoxClient {
  productName: string;
  brandName: string;
  context: () => FeedbackBoxHostContext;
  list(): Promise<WishRequest[]>;
  get(requestId: string): Promise<RequestDetails>;
  create(payload: CreateWishPayload): Promise<CreateWishResponse>;
  message(requestId: string, message: string): Promise<RequestDetails>;
  confirm(requestId: string, contractId: string): Promise<RequestDetails>;
  previewDecision(
    requestId: string,
    decision: "approve" | "revise" | "reject",
    note?: string,
  ): Promise<WishRequest>;
  uploadCapture(blob: Blob): Promise<string>;
}
