import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";

const commandSchema = z.object({
  command: z.string().min(1),
  args: z.array(z.string()).default([]),
});

const manifestSchema = z.object({
  version: z.number().int().positive(),
  project: z.string().min(1),
  commands: z.object({
    install: commandSchema,
    validate: z.array(commandSchema).min(1),
  }),
  protected_paths: z.array(z.string()).min(1),
  dependency_allowlist: z.array(z.string()),
  limits: z.object({
    max_changed_files: z.number().int().positive(),
    max_changed_lines: z.number().int().positive(),
    sandbox_minutes: z.number().int().positive().max(30),
    max_cost_usd: z.number().positive(),
  }),
  categories: z.object({
    safe: z.array(z.string()),
    spec_only: z.array(z.string()),
    rejected: z.array(z.string()),
  }),
  naatiace: z.object({
    study_mode: z.object({ personal_controls_allowed: z.boolean() }),
    mock_exam: z.object({
      preserve_timing: z.boolean(),
      preserve_repeat_rules: z.boolean(),
    }),
  }),
  preview_fixture: z.record(z.string(), z.unknown()),
  flag_provider: z.object({
    adapter: z.string(),
    prefix: z.string(),
    default: z.boolean(),
  }),
});

export type FeedbackBoxPolicyManifest = z.infer<typeof manifestSchema>;

let cachedManifest: FeedbackBoxPolicyManifest | undefined;

export async function loadPolicyManifest(): Promise<FeedbackBoxPolicyManifest> {
  if (cachedManifest) return cachedManifest;
  const filename = path.join(process.cwd(), ".feedbackbox", "config.yml");
  const contents = await readFile(filename, "utf8");
  cachedManifest = manifestSchema.parse(parse(contents));
  return cachedManifest;
}
