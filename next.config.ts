import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  typedRoutes: true,
  transpilePackages: [
    "@feedbackbox/core",
    "@feedbackbox/react",
    "@feedbackbox/server",
  ],
  serverExternalPackages: [
    "@anthropic-ai/claude-agent-sdk",
    "@openai/codex-sdk",
  ],
};

export default withWorkflow(nextConfig);
