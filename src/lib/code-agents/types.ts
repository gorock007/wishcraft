import type {
  CodeAgentOutput,
  RequestContract,
  RequestContextSnapshot,
  UsageRecord,
} from "@feedbackbox/core";
import type { FeedbackBoxPolicyManifest } from "@/lib/policy-manifest";

export interface RepositorySnapshot {
  baseCommit: string;
  workspacePath: string;
  archiveUrl?: string;
  directoryName?: string;
}

export interface CodeAgentInput {
  contract: RequestContract;
  context: RequestContextSnapshot;
  repository: RepositorySnapshot;
  policy: FeedbackBoxPolicyManifest;
  fixture: Record<string, unknown>;
  budgetUsd: number;
  repairNotes?: string[];
  resumeSessionId?: string;
}

export interface CodeAgent {
  readonly provider: "claude" | "codex" | "simulator";
  run(input: CodeAgentInput): Promise<CodeAgentOutput>;
}

export class CodeAgentExecutionError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retryable: boolean,
    readonly sessionId?: string,
    readonly usage?: UsageRecord,
    readonly costUsd?: number,
    readonly output?: CodeAgentOutput,
  ) {
    super(message);
    this.name = "CodeAgentExecutionError";
  }
}
