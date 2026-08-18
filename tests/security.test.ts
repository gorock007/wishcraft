import { describe, expect, it } from "vitest";
import {
  createHostIdentityToken,
  signWebhookPayload,
  verifyHostIdentityToken,
  verifyWebhookSignature,
} from "@feedbackbox/server";
import { redactText, sanitizeRecentEvents } from "@feedbackbox/core";

const secret = "test-secret-with-at-least-thirty-two-bytes-long";

describe("host identity and payload security", () => {
  it("signs a short-lived opaque host identity with allowlisted traits", async () => {
    const token = await createHostIdentityToken(
      {
        project: "opaque_project_key",
        user: "opaque_user_key",
        workspace: "opaque_workspace_key",
        traits: {
          plan: "paid",
          language: "English",
          email: "private@example.com",
        },
        nonce: "nonce-1",
      },
      {
        secret,
        issuer: "naatiace-host",
        audience: "feedbackbox",
        expiresIn: "2m",
        allowedTraitKeys: ["plan", "language"],
      },
    );
    const claims = await verifyHostIdentityToken(token, {
      secret,
      issuer: "naatiace-host",
      audience: "feedbackbox",
    });
    expect(claims.user).toBe("opaque_user_key");
    expect(claims.traits).toEqual({ plan: "paid", language: "English" });
    await expect(
      verifyHostIdentityToken(token, {
        secret,
        issuer: "naatiace-host",
        audience: "another-service",
      }),
    ).rejects.toThrow();
  });

  it("requires at least 32 bytes of signing entropy", async () => {
    await expect(
      createHostIdentityToken(
        { project: "p", user: "u", nonce: "n" },
        { secret: "too-short" },
      ),
    ).rejects.toThrow("32 bytes");
  });

  it("verifies webhook HMACs without timing-unsafe string comparison", () => {
    const payload = JSON.stringify({ type: "user.removed", id: "u1" });
    const signature = signWebhookPayload(payload, secret);
    expect(verifyWebhookSignature(payload, signature, secret)).toBe(true);
    expect(verifyWebhookSignature(`${payload}x`, signature, secret)).toBe(
      false,
    );
  });

  it("redacts secrets and drops non-allowlisted telemetry", () => {
    const redacted = redactText(
      "email private@example.com authorization=secret session:abc api_key=xyz Bearer token.value",
    );
    expect(redacted).not.toContain("private@example.com");
    expect(redacted).not.toContain("secret");
    expect(redacted).not.toContain("abc");
    expect(redacted).not.toContain("xyz");
    expect(redacted).not.toContain("token.value");
    expect(
      sanitizeRecentEvents([
        {
          name: "voice_recorded",
          at: new Date().toISOString(),
          properties: { audio: "raw" },
        },
        {
          name: "audio_played",
          at: new Date().toISOString(),
          properties: { speed: 0.8, transcript: "private", token: "secret" },
        },
      ]),
    ).toEqual([
      expect.objectContaining({
        name: "audio_played",
        properties: { speed: 0.8 },
      }),
    ]);
  });
});
