import "server-only";
import { Codex } from "@openai/codex-sdk";
import type { CodeAgentOutput } from "@feedbackbox/core";
import { stringify } from "yaml";
import type { CodeAgent, CodeAgentInput } from "./types";
import { CodeAgentExecutionError } from "./types";
import {
  agentResultSchema,
  buildAgentPrompt,
  collectPatch,
  parseAgentMetadata,
} from "./shared";

export class CodexCodeAgent implements CodeAgent {
  readonly provider = "codex" as const;

  async run(input: CodeAgentInput): Promise<CodeAgentOutput> {
    const brokerUrl = process.env.FEEDBACKBOX_AGENT_BROKER_URL;
    const brokerKey = process.env.FEEDBACKBOX_AGENT_BROKER_KEY;
    if (!brokerUrl || !brokerKey) {
      throw new CodeAgentExecutionError(
        "The scoped code-agent broker is not configured.",
        "broker_unavailable",
        true,
      );
    }
    const codex = new Codex({
      baseUrl: brokerUrl,
      apiKey: brokerKey,
      env: {
        PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
        LANG: "C.UTF-8",
        TMPDIR: "/tmp",
        CODEX_HOME: `/tmp/feedbackbox-codex-${input.contract.requestId}`,
      },
    });
    const threadOptions = {
      model: process.env.FEEDBACKBOX_CODEX_MODEL ?? "gpt-5.6-sol",
      sandboxMode: "workspace-write",
      workingDirectory: input.repository.workspacePath,
      skipGitRepoCheck: false,
      networkAccessEnabled: false,
      webSearchMode: "disabled",
      approvalPolicy: "never",
      modelReasoningEffort: "high",
    } as const;
    const thread = input.resumeSessionId
      ? codex.resumeThread(input.resumeSessionId, threadOptions)
      : codex.startThread(threadOptions);
    const prompt = buildAgentPrompt(
      input.contract,
      stringify(input.policy),
      input.fixture,
      input.repairNotes,
    );
    let turn;
    try {
      turn = await thread.run(prompt, { outputSchema: agentResultSchema });
    } catch (error) {
      throw new CodeAgentExecutionError(
        error instanceof Error ? error.message : "Codex failed to run.",
        "codex_execution_failed",
        false,
        thread.id ?? undefined,
      );
    }
    const { patch, manifest } = await collectPatch(
      input.repository.workspacePath,
      input.repository.baseCommit,
    );
    if (!patch.trim()) {
      throw new CodeAgentExecutionError(
        "Codex completed without producing a patch.",
        "empty_patch",
        false,
        thread.id ?? undefined,
        {
          inputTokens: turn.usage?.input_tokens ?? 0,
          outputTokens: turn.usage?.output_tokens ?? 0,
          cachedInputTokens: turn.usage?.cached_input_tokens ?? 0,
          reasoningTokens: turn.usage?.reasoning_output_tokens ?? 0,
        },
        0,
      );
    }
    let structured: unknown;
    try {
      structured = JSON.parse(turn.finalResponse);
    } catch {
      structured = undefined;
    }
    return {
      patch,
      manifest,
      commands: [],
      ...parseAgentMetadata(structured),
      usage: {
        inputTokens: turn.usage?.input_tokens ?? 0,
        outputTokens: turn.usage?.output_tokens ?? 0,
        cachedInputTokens: turn.usage?.cached_input_tokens ?? 0,
        reasoningTokens: turn.usage?.reasoning_output_tokens ?? 0,
      },
      costUsd: 0,
      sessionId: thread.id ?? undefined,
    };
  }
}
