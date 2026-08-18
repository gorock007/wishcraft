import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { importPKCS8, SignJWT } from "jose";
import type { PatchManifest } from "@feedbackbox/core";

const GITHUB_API = "https://api.github.com";
const GITHUB_API_VERSION = "2026-03-10";

export const GITHUB_APP_PERMISSIONS = {
  contents: "write",
  pull_requests: "write",
  metadata: "read",
  checks: "read",
} as const;

interface GitHubConfig {
  appId: string;
  privateKey: string;
  installationId: string;
  owner: string;
  repository: string;
  defaultBranch: string;
}

export interface DraftPullRequestInput {
  requestId: string;
  title: string;
  body: string;
  baseCommit: string;
  workspacePath: string;
  manifest: PatchManifest;
}

export interface DraftPullRequestResult {
  url: string;
  number: number;
  branch: string;
  headCommit: string;
}

export class StaleRepositoryBaseError extends Error {
  constructor(
    readonly expected: string,
    readonly actual: string,
  ) {
    super(`The base branch changed from ${expected} to ${actual}.`);
    this.name = "StaleRepositoryBaseError";
  }
}

function configuration(): GitHubConfig {
  const repository = process.env.GITHUB_REPOSITORY;
  const repositoryParts = repository?.split("/") ?? [];
  if (
    repositoryParts.length !== 2 ||
    repositoryParts.some((part) => !part.trim())
  ) {
    throw new Error(
      "GITHUB_REPOSITORY must identify exactly one repository as owner/name.",
    );
  }
  const [owner, name] = repositoryParts;
  const values = {
    appId: process.env.GITHUB_APP_ID,
    privateKey: process.env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    installationId: process.env.GITHUB_INSTALLATION_ID,
    owner,
    repository: name,
    defaultBranch: process.env.GITHUB_DEFAULT_BRANCH ?? "main",
  };
  if (Object.values(values).some((value) => !value)) {
    throw new Error(
      "The selected-repository GitHub App is not fully configured.",
    );
  }
  return values as GitHubConfig;
}

async function appJwt(config: GitHubConfig): Promise<string> {
  const key = await importPKCS8(config.privateKey, "RS256");
  const issuedAt = Math.floor(Date.now() / 1000) - 30;
  return new SignJWT({})
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(config.appId)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + 9 * 60)
    .sign(key);
}

async function installationToken(config: GitHubConfig): Promise<string> {
  const response = await fetch(
    `${GITHUB_API}/app/installations/${config.installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${await appJwt(config)}`,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": GITHUB_API_VERSION,
      },
      body: JSON.stringify({
        repositories: [config.repository],
        permissions: GITHUB_APP_PERMISSIONS,
      }),
    },
  );
  if (!response.ok)
    throw new Error(`GitHub installation token failed (${response.status}).`);
  const payload = (await response.json()) as { token: string };
  return payload.token;
}

async function github<T>(
  config: GitHubConfig,
  token: string,
  endpoint: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${GITHUB_API}${endpoint}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": GITHUB_API_VERSION,
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`GitHub API ${response.status}: ${detail}`);
  }
  return response.json() as Promise<T>;
}

function branchName(requestId: string, baseCommit: string): string {
  const safeRequest = requestId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 40);
  return `feedback-box/${safeRequest}-${baseCommit.slice(0, 8)}`;
}

export async function createDraftPullRequest(
  input: DraftPullRequestInput,
): Promise<DraftPullRequestResult> {
  const config = configuration();
  const token = await installationToken(config);
  const prefix = `/repos/${config.owner}/${config.repository}`;
  const reference = await github<{ object: { sha: string } }>(
    config,
    token,
    `${prefix}/git/ref/heads/${encodeURIComponent(config.defaultBranch)}`,
  );
  if (reference.object.sha !== input.baseCommit) {
    throw new StaleRepositoryBaseError(input.baseCommit, reference.object.sha);
  }
  const baseCommit = await github<{ tree: { sha: string } }>(
    config,
    token,
    `${prefix}/git/commits/${reference.object.sha}`,
  );
  const treeEntries: Array<{
    path: string;
    mode: "100644";
    type: "blob";
    sha: string | null;
  }> = [];
  for (const file of input.manifest.changedFiles) {
    const absolutePath = path.resolve(input.workspacePath, file.path);
    if (
      !absolutePath.startsWith(
        `${path.resolve(input.workspacePath)}${path.sep}`,
      )
    ) {
      throw new Error(
        "The patch contains a path outside the staged repository.",
      );
    }
    try {
      const content = await readFile(absolutePath);
      const blob = await github<{ sha: string }>(
        config,
        token,
        `${prefix}/git/blobs`,
        {
          method: "POST",
          body: JSON.stringify({
            content: content.toString("base64"),
            encoding: "base64",
          }),
        },
      );
      treeEntries.push({
        path: file.path,
        mode: "100644",
        type: "blob",
        sha: blob.sha,
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      treeEntries.push({
        path: file.path,
        mode: "100644",
        type: "blob",
        sha: null,
      });
    }
  }
  const tree = await github<{ sha: string }>(
    config,
    token,
    `${prefix}/git/trees`,
    {
      method: "POST",
      body: JSON.stringify({
        base_tree: baseCommit.tree.sha,
        tree: treeEntries,
      }),
    },
  );
  const commit = await github<{ sha: string }>(
    config,
    token,
    `${prefix}/git/commits`,
    {
      method: "POST",
      body: JSON.stringify({
        message: `Feedback Box: ${input.title}`,
        tree: tree.sha,
        parents: [input.baseCommit],
      }),
    },
  );
  const branch = branchName(input.requestId, input.baseCommit);
  await github(config, token, `${prefix}/git/refs`, {
    method: "POST",
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }),
  });
  const pullRequest = await github<{ html_url: string; number: number }>(
    config,
    token,
    `${prefix}/pulls`,
    {
      method: "POST",
      body: JSON.stringify({
        title: input.title,
        body: input.body,
        head: branch,
        base: config.defaultBranch,
        draft: true,
      }),
    },
  );
  return {
    url: pullRequest.html_url,
    number: pullRequest.number,
    branch,
    headCommit: commit.sha,
  };
}

export async function getDefaultBranchHead(): Promise<string> {
  const config = configuration();
  const token = await installationToken(config);
  const reference = await github<{ object: { sha: string } }>(
    config,
    token,
    `/repos/${config.owner}/${config.repository}/git/ref/heads/${encodeURIComponent(config.defaultBranch)}`,
  );
  return reference.object.sha;
}
