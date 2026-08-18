import { afterEach, describe, expect, it, vi } from "vitest";
import { exportPKCS8, generateKeyPair } from "jose";
import {
  getDefaultBranchHead,
  GITHUB_APP_PERMISSIONS,
} from "@/lib/integrations/github";

const environmentKeys = [
  "GITHUB_APP_ID",
  "GITHUB_APP_PRIVATE_KEY",
  "GITHUB_INSTALLATION_ID",
  "GITHUB_REPOSITORY",
  "GITHUB_DEFAULT_BRANCH",
] as const;

const originalEnvironment = new Map(
  environmentKeys.map((key) => [key, process.env[key]]),
);

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of environmentKeys) {
    const value = originalEnvironment.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function configureGitHub(): Promise<void> {
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  process.env.GITHUB_APP_ID = "12345";
  process.env.GITHUB_APP_PRIVATE_KEY = await exportPKCS8(privateKey);
  process.env.GITHUB_INSTALLATION_ID = "67890";
  process.env.GITHUB_REPOSITORY = "gorock007/Naatiace";
  process.env.GITHUB_DEFAULT_BRANCH = "main";
}

describe("GitHub App integration", () => {
  it("mints a token scoped to only the configured repository and permissions", async () => {
    await configureGitHub();
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = input.toString();
        requests.push({ url, init });
        if (url.endsWith("/access_tokens")) {
          return Response.json({ token: "ghs_test" });
        }
        return Response.json({ object: { sha: "abc123" } });
      }),
    );

    await expect(getDefaultBranchHead()).resolves.toBe("abc123");

    const tokenRequest = requests[0];
    expect(tokenRequest?.url).toContain(
      "/app/installations/67890/access_tokens",
    );
    expect(tokenRequest?.init?.method).toBe("POST");
    expect(JSON.parse(String(tokenRequest?.init?.body))).toEqual({
      repositories: ["Naatiace"],
      permissions: GITHUB_APP_PERMISSIONS,
    });
    expect(requests[1]?.url).toContain(
      "/repos/gorock007/Naatiace/git/ref/heads/main",
    );
  });

  it("rejects a repository value broader than owner/name", async () => {
    await configureGitHub();
    process.env.GITHUB_REPOSITORY = "gorock007/Naatiace/extra";

    await expect(getDefaultBranchHead()).rejects.toThrow(
      "exactly one repository",
    );
  });
});
