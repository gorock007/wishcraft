import { z } from "zod";

export const recentEventSchema = z.object({
  name: z.string().min(1).max(80),
  at: z.iso.datetime(),
  properties: z.record(
    z.string(),
    z.union([z.string(), z.number(), z.boolean()]),
  ),
});

export const selectedElementSchema = z.object({
  tag: z.string().min(1).max(40),
  id: z.string().max(120).optional(),
  role: z.string().max(80).optional(),
  ariaLabel: z.string().max(240).optional(),
  text: z.string().max(500).optional(),
  selector: z.string().max(500).optional(),
  rect: z
    .object({
      x: z.number(),
      y: z.number(),
      width: z.number().nonnegative(),
      height: z.number().nonnegative(),
    })
    .optional(),
});

export const createRequestSchema = z.object({
  prompt: z.string().trim().min(8).max(5000),
  route: z.string().min(1).max(500),
  appVersion: z.string().min(1).max(100),
  language: z.string().min(2).max(35),
  plan: z.string().min(1).max(80),
  selectedElement: selectedElementSchema.optional(),
  attachmentIds: z.array(z.string().min(1).max(180)).max(5).default([]),
  recentEvents: z.array(recentEventSchema).max(20).default([]),
});

export const requestMessageSchema = z.object({
  message: z.string().trim().min(1).max(5000),
});

export const confirmRequestSchema = z.object({
  contractId: z.string().min(1).max(180),
});

export const previewDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("approve"),
    note: z.string().max(1000).optional(),
  }),
  z.object({
    decision: z.literal("revise"),
    note: z.string().trim().min(3).max(2000),
  }),
  z.object({
    decision: z.literal("reject"),
    note: z.string().max(2000).optional(),
  }),
]);

export const operatorDecisionSchema = z.object({
  decision: z.enum(["approve", "reject", "request_changes"]),
  note: z.string().max(2000).optional(),
});

export type CreateRequestInput = z.infer<typeof createRequestSchema>;
export type PreviewDecisionInput = z.infer<typeof previewDecisionSchema>;
