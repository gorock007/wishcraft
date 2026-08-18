import "server-only";
import { ClaudeCodeAgent } from "./claude";
import { CodexCodeAgent } from "./codex";
import { SimulatorCodeAgent } from "./simulator";
import type { CodeAgent } from "./types";

export function codeAgent(provider: CodeAgent["provider"]): CodeAgent {
  if (provider === "claude") return new ClaudeCodeAgent();
  if (provider === "codex") return new CodexCodeAgent();
  return new SimulatorCodeAgent();
}

export * from "./types";
