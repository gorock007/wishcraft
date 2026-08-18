import "server-only";

interface VercelDeployment {
  uid: string;
  url: string;
  state: string;
  meta?: Record<string, string>;
}

export async function findVercelPreview(commitSha: string): Promise<{
  deploymentId: string;
  url: string;
  ready: boolean;
} | null> {
  const token = process.env.VERCEL_TOKEN;
  const projectId = process.env.VERCEL_PROJECT_ID;
  if (!token || !projectId) return null;
  const query = new URLSearchParams({ projectId, limit: "20" });
  if (process.env.VERCEL_TEAM_ID)
    query.set("teamId", process.env.VERCEL_TEAM_ID);
  const response = await fetch(
    `https://api.vercel.com/v6/deployments?${query}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (!response.ok)
    throw new Error(`Vercel deployment lookup failed (${response.status}).`);
  const payload = (await response.json()) as {
    deployments: VercelDeployment[];
  };
  const deployment = payload.deployments.find(
    (candidate) => candidate.meta?.githubCommitSha === commitSha,
  );
  if (!deployment) return null;
  return {
    deploymentId: deployment.uid,
    url: `https://${deployment.url}`,
    ready: deployment.state === "READY",
  };
}
