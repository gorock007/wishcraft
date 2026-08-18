import type { Feature, RequestContract } from "@feedbackbox/core";

const stopWords = new Set([
  "about",
  "after",
  "again",
  "could",
  "feature",
  "should",
  "their",
  "there",
  "these",
  "thing",
  "users",
  "would",
]);

const concepts: Record<string, string> = {
  account: "personal",
  appearance: "interface",
  audio: "practice-media",
  dashboard: "interface",
  density: "interface",
  filter: "discovery",
  fluency: "scoring",
  input: "practice-media",
  layout: "interface",
  microphone: "practice-media",
  mistake: "discovery",
  playback: "practice-media",
  repeat: "practice-media",
  result: "discovery",
  scoring: "scoring",
  speed: "practice-media",
  theme: "interface",
  topic: "discovery",
  vocabulary: "discovery",
  word: "discovery",
};

function normalizeTerm(word: string): string {
  return word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word;
}

function terms(value: string): Set<string> {
  const result = new Set<string>();
  for (const rawWord of value.toLowerCase().split(/[^a-z0-9]+/)) {
    const word = normalizeTerm(rawWord);
    if (word.length < 4 || stopWords.has(word)) continue;
    result.add(word);
    const concept = concepts[word];
    if (concept) result.add(concept);
  }
  return result;
}

export function semanticSimilarity(left: string, right: string): number {
  const a = terms(left);
  const b = terms(right);
  if (a.size === 0 || b.size === 0) return 0;
  const intersection = [...a].filter((word) => b.has(word)).length;
  const union = new Set([...a, ...b]).size;
  const jaccard = intersection / union;
  const containment = intersection / Math.min(a.size, b.size);
  return jaccard * 0.65 + containment * 0.35;
}

export function findReusableFeature(
  contract: RequestContract,
  features: Feature[],
): Feature | undefined {
  return features
    .map((feature) => ({
      feature,
      score: semanticSimilarity(
        `${contract.problem} ${contract.desiredBehavior}`,
        `${feature.name} ${feature.description}`,
      ),
    }))
    .filter(
      ({ feature, score }) =>
        !["retired", "killed"].includes(feature.status) && score >= 0.24,
    )
    .sort((left, right) => right.score - left.score)[0]?.feature;
}
