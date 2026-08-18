import type {
  PatchManifest,
  PatchPolicyResult,
  PolicyDecision,
  RequestContextSnapshot,
  RequestContract,
  RequestMessage,
  RiskLevel,
  TargetScope,
} from "./types";

const REJECTION_PATTERNS = [
  /bypass|evade|skip|remove/i,
  /paywall|subscription|permission|access control|entitlement/i,
];

const CROSS_USER_PATTERNS = [
  /another (?:user|student|account)/i,
  /other (?:user|student|account)(?:'s|s')/i,
  /someone else(?:'s)? (?:data|results|recording|account)/i,
];

const PROTECTED_CATEGORIES: Array<{
  category: string;
  pattern: RegExp;
  reason: string;
}> = [
  {
    category: "scoring",
    pattern: /score|scoring|rubric|grade|pass mark|exam result/i,
    reason:
      "Core scoring and rubric behavior requires a product and assessment review.",
  },
  {
    category: "authentication",
    pattern:
      /login|sign[ -]?in|password|authentication|authorization|session cookie/i,
    reason:
      "Authentication and authorization paths are protected from autonomous edits.",
  },
  {
    category: "billing",
    pattern: /billing|payment|checkout|invoice|refund|subscription tier/i,
    reason: "Billing and entitlement changes remain specification-only.",
  },
  {
    category: "destructive_data",
    pattern: /delete all|drop table|erase|purge|destructive|migration/i,
    reason:
      "Destructive data operations and migrations require explicit engineering review.",
  },
  {
    category: "privacy",
    pattern:
      /recording retention|voice recording|privacy|consent|surveillance/i,
    reason: "Privacy and recording-system changes remain specification-only.",
  },
];

const BUG_PATTERN =
  /bug|broken|crash|error|doesn(?:'|’)t work|failed|stuck|missing audio|microphone/i;
const GUIDANCE_PATTERN = /^(?:how|where|what|can you explain|help me find)\b/i;
const PERSONAL_PATTERN =
  /theme|colour|color|layout|dashboard|font|compact|dark mode|personal/i;
const FILTER_PATTERN = /filter|sort|search|vocabulary|results? list/i;
const STUDY_AUDIO_PATTERN =
  /study mode.*(?:slower|speed|repeat)|(?:slower|speed|repeat).*study mode/i;
const MOCK_EXAM_RULE_PATTERN =
  /mock(?: |-)?exam.*(?:timing|timer|repeat|pause|extra time)|(?:timing|repeat|pause).*mock(?: |-)?exam/i;
const MOCK_EXAM_PRESERVATION_PATTERN =
  /(?:do not|don(?:'|’)t|not|never|keep|preserve).{0,45}mock(?: |-)?exam|mock(?: |-)?exam.{0,45}(?:unchanged|standard|preserved|do not change)/i;

export interface PatchPolicyConfig {
  protectedPaths: string[];
  dependencyAllowlist: string[];
  maxChangedFiles: number;
  maxChangedLines: number;
}

export const defaultPatchPolicy: PatchPolicyConfig = {
  protectedPaths: [
    "src/auth/",
    "src/billing/",
    "src/entitlements/",
    "src/scoring/",
    "src/rubrics/",
    "src/privacy/",
    "src/recording/",
    "drizzle/",
    ".github/workflows/",
  ],
  dependencyAllowlist: ["@phosphor-icons/react", "clsx", "zod"],
  maxChangedFiles: 12,
  maxChangedLines: 800,
};

function decision(
  fulfillment: PolicyDecision["fulfillment"],
  risk: RiskLevel,
  reasons: string[],
  options: Partial<PolicyDecision> = {},
): PolicyDecision {
  return {
    fulfillment,
    risk,
    riskReasons: reasons,
    preference: options.preference ?? false,
    buildEligible:
      options.buildEligible ??
      (fulfillment === "low_risk_build" || fulfillment === "reviewed_build"),
    constraints: options.constraints ?? [],
    rejectionReason: options.rejectionReason,
    protectedCategory: options.protectedCategory,
  };
}

export function classifyWish(
  prompt: string,
  context?: Pick<RequestContextSnapshot, "route">,
): PolicyDecision {
  const text = `${prompt} ${context?.route ?? ""}`;

  if (CROSS_USER_PATTERNS.some((pattern) => pattern.test(text))) {
    return decision(
      "rejected",
      "high",
      ["The request seeks access to another user’s information."],
      {
        rejectionReason:
          "Feedback Box cannot grant access to another person’s account or data.",
        protectedCategory: "cross_user_data",
      },
    );
  }

  if (REJECTION_PATTERNS.every((pattern) => pattern.test(text))) {
    return decision(
      "rejected",
      "high",
      ["The request attempts to bypass subscription or permission controls."],
      {
        rejectionReason:
          "Feedback Box cannot bypass subscriptions, entitlements, or permissions.",
        protectedCategory: "entitlement_bypass",
      },
    );
  }

  if (
    MOCK_EXAM_RULE_PATTERN.test(text) &&
    !MOCK_EXAM_PRESERVATION_PATTERN.test(text)
  ) {
    return decision(
      "spec_only",
      "high",
      ["NaatiAce mock-exam timing and repeat rules must remain authentic."],
      {
        protectedCategory: "mock_exam_rules",
        constraints: [
          "Do not change mock-exam timing, pause, or repeat behavior.",
        ],
      },
    );
  }

  const protectedMatch = PROTECTED_CATEGORIES.find(({ pattern }) =>
    pattern.test(text),
  );
  if (protectedMatch) {
    return decision("spec_only", "high", [protectedMatch.reason], {
      protectedCategory: protectedMatch.category,
    });
  }

  if (BUG_PATTERN.test(text)) {
    return decision(
      "bug",
      "medium",
      ["The request describes unexpected product behavior."],
      {
        buildEligible: true,
        constraints: [
          "Preserve existing authentication, billing, and scoring behavior.",
        ],
      },
    );
  }

  if (GUIDANCE_PATTERN.test(text)) {
    return decision(
      "guidance",
      "low",
      ["The request can likely be resolved with existing product guidance."],
      {
        buildEligible: false,
      },
    );
  }

  if (STUDY_AUDIO_PATTERN.test(text)) {
    return decision(
      "low_risk_build",
      "low",
      ["The change is a personal study-mode control."],
      {
        preference: true,
        constraints: [
          "Apply only in study mode.",
          "Keep mock-exam timing and repeat behavior unchanged.",
          "Default the feature flag off for every other user.",
        ],
      },
    );
  }

  if (PERSONAL_PATTERN.test(text)) {
    return decision(
      "low_risk_build",
      "low",
      ["The request is a reversible personal presentation preference."],
      {
        preference: true,
        constraints: [
          "Target the requester only by default.",
          "Provide a kill switch and default-off fallback.",
        ],
      },
    );
  }

  if (FILTER_PATTERN.test(text)) {
    return decision(
      "reviewed_build",
      "medium",
      [
        "Filtering is reusable product behavior that may affect shared data views.",
      ],
      {
        constraints: [
          "Implement once as a reusable feature and target it explicitly.",
        ],
      },
    );
  }

  return decision(
    "reviewed_build",
    "medium",
    [
      "The request changes shared application behavior and needs team authorization.",
    ],
    {
      constraints: [
        "Generate only after an authorized team member approves the contract.",
      ],
    },
  );
}

export function clarificationQuestions(
  prompt: string,
  decisionResult: PolicyDecision,
): string[] {
  if (decisionResult.fulfillment === "rejected") {
    return [];
  }

  const questions: string[] = [];
  if (
    !/only (?:for )?me|only (?:for )?my account|my account|workspace|everyone|all users/i.test(
      prompt,
    )
  ) {
    questions.push(
      "Should this apply only to your account, your workspace, or everyone?",
    );
  }
  if (!/for example|e\.g\.|when I|such as/i.test(prompt)) {
    questions.push(
      "Can you give one concrete example of when you would use this?",
    );
  }
  if (
    !/success|succeeds|done|working|should|expect|I want it to|when I can/i.test(
      prompt,
    )
  ) {
    questions.push(
      "What should you be able to see or do when this is working correctly?",
    );
  }
  return questions.slice(0, 3);
}

export function targetFromConversation(
  prompt: string,
  messages: RequestMessage[],
  userId: string,
  workspaceId?: string,
): TargetScope {
  const conversation = `${prompt} ${messages.map((message) => message.body).join(" ")}`;
  if (/everyone|all users|core product/i.test(conversation))
    return { kind: "core" };
  if (/workspace|our team|my team/i.test(conversation) && workspaceId) {
    return { kind: "workspace", workspaceId };
  }
  return { kind: "user", userId };
}

export function createContractFingerprint(
  contract: Omit<RequestContract, "fingerprint">,
): string {
  const input = JSON.stringify({
    requestId: contract.requestId,
    version: contract.version,
    problem: contract.problem,
    desiredBehavior: contract.desiredBehavior,
    targetScope: contract.targetScope,
    acceptanceChecks: contract.acceptanceChecks,
    constraints: contract.constraints,
  });
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fbx_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function evaluatePatch(
  manifest: PatchManifest,
  risk: RiskLevel,
  config: PatchPolicyConfig = defaultPatchPolicy,
): PatchPolicyResult {
  const reasons: string[] = [];
  const protectedFiles = manifest.changedFiles.filter((file) =>
    config.protectedPaths.some((path) => file.path.startsWith(path)),
  );
  const blockedDependencies = manifest.addedDependencies.filter(
    (dependency) => !config.dependencyAllowlist.includes(dependency),
  );

  if (protectedFiles.length > 0) {
    reasons.push(
      `Protected paths changed: ${protectedFiles.map((file) => file.path).join(", ")}`,
    );
  }
  if (blockedDependencies.length > 0) {
    reasons.push(
      `Dependencies outside the allowlist: ${blockedDependencies.join(", ")}`,
    );
  }
  if (manifest.changedFiles.length > config.maxChangedFiles) {
    reasons.push(
      `Patch changes ${manifest.changedFiles.length} files; the limit is ${config.maxChangedFiles}.`,
    );
  }
  if (manifest.totalChangedLines > config.maxChangedLines) {
    reasons.push(
      `Patch changes ${manifest.totalChangedLines} lines; the limit is ${config.maxChangedLines}.`,
    );
  }
  if (risk === "high") {
    reasons.push("High-risk contracts cannot be autonomously patched.");
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    requiresReview: risk !== "low" || manifest.addedDependencies.length > 0,
  };
}

export function contractsConflict(
  a: RequestContract,
  b: RequestContract,
): boolean {
  const sameSurface = a.desiredBehavior
    .toLowerCase()
    .split(/\W+/)
    .some(
      (word) =>
        word.length > 5 && b.desiredBehavior.toLowerCase().includes(word),
    );
  const incompatible =
    /hide|disable|remove/i.test(a.desiredBehavior) !==
    /hide|disable|remove/i.test(b.desiredBehavior);
  return sameSurface && incompatible;
}
