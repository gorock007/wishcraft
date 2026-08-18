import "server-only";
import { query, type SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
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

export class ClaudeCodeAgent implements CodeAgent {
  readonly provider = "claude" as const;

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
    const prompt = buildAgentPrompt(
      input.contract,
      stringify(input.policy),
      input.fixture,
      input.repairNotes,
    );
    let result: SDKResultMessage | undefined;
    const session = query({
      prompt,
      options: {
        cwd: input.repository.workspacePath,
        model: process.env.FEEDBACKBOX_CLAUDE_MODEL ?? "claude-sonnet-5",
        maxTurns: 24,
        maxBudgetUsd: input.budgetUsd,
        tools: ["Read", "Glob", "Grep", "Edit", "Write"],
        allowedTools: ["Read", "Glob", "Grep", "Edit", "Write"],
        disallowedTools: ["Bash", "WebFetch", "WebSearch", "Task"],
        permissionMode: "acceptEdits",
        persistSession: true,
        resume: input.resumeSessionId,
        outputFormat: { type: "json_schema", schema: agentResultSchema },
        env: {
          PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
          ANTHROPIC_BASE_URL: brokerUrl,
          ANTHROPIC_API_KEY: brokerKey,
          CLAUDE_AGENT_SDK_CLIENT_APP: "feedback-box/0.1.0",
        },
      },
    });
    for await (const message of session) {
      if (message.type === "result") result = message;
    }
    if (!result || result.subtype !== "success") {
      throw new CodeAgentExecutionError(
        result && "errors" in result
          ? result.errors.join("; ") ||
              "Claude did not complete the coding session."
          : "Claude did not return a coding result.",
        result?.subtype ?? "missing_result",
        result?.subtype !== "error_max_budget_usd",
        result?.session_id,
        result
          ? {
              inputTokens: result.usage.input_tokens,
              outputTokens: result.usage.output_tokens,
              cachedInputTokens: result.usage.cache_read_input_tokens,
            }
          : undefined,
        result?.total_cost_usd,
      );
    }
    const { patch, manifest } = await collectPatch(
      input.repository.workspacePath,
      input.repository.baseCommit,
    );
    if (!patch.trim()) {
      throw new CodeAgentExecutionError(
        "Claude completed without producing a patch.",
        "empty_patch",
        true,
        result.session_id,
        {
          inputTokens: result.usage.input_tokens,
          outputTokens: result.usage.output_tokens,
          cachedInputTokens: result.usage.cache_read_input_tokens,
        },
        result.total_cost_usd,
      );
    }
    const metadata = parseAgentMetadata(result.structured_output);
    return {
      patch,
      manifest,
      commands: [],
      ...metadata,
      usage: {
        inputTokens: result.usage.input_tokens,
        outputTokens: result.usage.output_tokens,
        cachedInputTokens: result.usage.cache_read_input_tokens,
      },
      costUsd: result.total_cost_usd,
      sessionId: result.session_id,
    };
  }
}
