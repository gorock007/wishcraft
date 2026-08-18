import "server-only";
import { hasDatabase } from "@/db";
import { DrizzleFeedbackRepository } from "./drizzle";
import { MemoryFeedbackRepository } from "./memory";
import type { FeedbackRepository } from "./repository";

const globalRepository = globalThis as typeof globalThis & {
  feedbackBoxRepository?: FeedbackRepository;
};

export const repository =
  globalRepository.feedbackBoxRepository ??
  (hasDatabase()
    ? new DrizzleFeedbackRepository()
    : new MemoryFeedbackRepository());

if (process.env.NODE_ENV !== "production") {
  globalRepository.feedbackBoxRepository = repository;
}

export * from "./memory";
export type * from "./repository";
