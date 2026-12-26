/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { beforeEach, describe, expect, it } from "vite-plus/test";
import type { DrainContext, WideEvent } from "evlog";
import { configureLoggerForTest, createLogger, serializeErrorForLog } from "./log";
import { safeErrorForLog } from "./safe-error-log-fields";

const drainedEvents: WideEvent[] = [];

beforeEach(() => {
  drainedEvents.length = 0;
  configureLoggerForTest({
    silent: true,
    drain: (context: DrainContext) => {
      drainedEvents.push(context.event);
    },
  });
});

describe("Logger Redaction", () => {
  it("should redact sensitive fields", () => {
    const logger = createLogger();

    logger.info(
      {
        apiKey: "sk-12345",
        safeField: "visible",
        nested: {
          password: "secret-password",
          token: "deep-token",
        },
        authTag: "some-tag",
      },
      "test message",
    );

    const [event] = drainedEvents;
    const nested = event?.nested as Record<string, unknown>;
    expect(event?.apiKey).toBe("[REDACTED]");
    expect(event?.safeField).toBe("visible");
    expect(nested.password).toBe("[REDACTED]");
    expect(nested.token).toBe("[REDACTED]");
    expect(event?.authTag).toBe("[REDACTED]");
    expect(event?.message).toBe("test message");
  });

  it("should redact a personal access token hash while keeping the display prefix", () => {
    const logger = createLogger();

    logger.info({
      apiKeyId: "3f1b7c2a-0000-4000-8000-000000000000",
      keyPrefix: "hl_AbCd",
      keyHash: "sha256-of-secret",
      personalAccessToken: { key_hash: "sha256-of-secret" },
    });

    const [event] = drainedEvents;
    expect(event?.keyHash).toBe("[REDACTED]");
    expect(event?.personalAccessToken).toBe("[REDACTED]");
    expect(event?.keyPrefix).toBe("hl_AbCd");
    expect(event?.apiKeyId).toBe("3f1b7c2a-0000-4000-8000-000000000000");
  });

  it("should redact a raw personal access token field", () => {
    const logger = createLogger();

    logger.info({
      personalAccessToken: "hl_raw_secret_token",
      settings: { personalAccessToken: "hl_nested_secret_token" },
    });

    const [event] = drainedEvents;
    const settings = event?.settings as Record<string, unknown>;
    expect(event?.personalAccessToken).toBe("[REDACTED]");
    expect(settings.personalAccessToken).toBe("[REDACTED]");
  });

  it("should redact owner emails and plaintext token fields", () => {
    const logger = createLogger();

    logger.info({
      email: "owner@example.com",
      owner: { email: "owner@example.com", userId: "user_123" },
      plainKey: "hl_secret_value",
    });

    const [event] = drainedEvents;
    const owner = event?.owner as Record<string, unknown>;
    expect(event?.email).toBe("[REDACTED]");
    expect(owner.email).toBe("[REDACTED]");
    expect(owner.userId).toBe("user_123");
    expect(event?.plainKey).toBe("[REDACTED]");
  });

  it("should redact sensitive headers", () => {
    const logger = createLogger();

    logger.info(
      {
        headers: {
          authorization: "Bearer secret-token",
          "x-api-key": "secret-api-key",
          "content-type": "application/json",
          cookie: "wos-session=secret-session",
          "x-workos-signature": "secret-signature",
        },
      },
      "test headers",
    );

    const headers = drainedEvents[0]?.headers as Record<string, unknown>;
    expect(headers.authorization).toBe("[REDACTED]");
    expect(headers["x-api-key"]).toBe("[REDACTED]");
    expect(headers["content-type"]).toBe("application/json");
    expect(headers.cookie).toBe("[REDACTED]");
    expect(headers["x-workos-signature"]).toBe("[REDACTED]");
  });

  it("should redact top-level hyphenated keys", () => {
    const logger = createLogger();

    logger.info({ "x-api-key": "top-level-key", "x-workos-signature": "sig" });

    const [event] = drainedEvents;
    expect(event?.["x-api-key"]).toBe("[REDACTED]");
    expect(event?.["x-workos-signature"]).toBe("[REDACTED]");
  });

  it("should redact child logger bindings", () => {
    const logger = createLogger("test").child({
      token: "child-token",
      requestId: "req_123",
    });

    logger.info("test child bindings");

    const [event] = drainedEvents;
    expect(event?.prefix).toBe("test");
    expect(event?.token).toBe("[REDACTED]");
    expect(event?.requestId).toBe("req_123");
  });

  it("should include record context when logging an error", () => {
    const logger = createLogger();

    logger.error(new Error("payment failed"), { userId: "user_123", requestId: "req_123" });

    const [event] = drainedEvents;
    const error = event?.error as Record<string, unknown>;
    expect(error.message).toBe("payment failed");
    expect(event?.userId).toBe("user_123");
    expect(event?.requestId).toBe("req_123");
  });

  it("should preserve serialized error messages alongside log messages", () => {
    const logger = createLogger();

    logger.error({ err: serializeErrorForLog(new Error("sandbox unavailable")) }, "sandbox failed");

    const [event] = drainedEvents;
    const err = event?.err as Record<string, unknown>;
    expect(event?.message).toBe("sandbox failed");
    expect(err.message).toBe("sandbox unavailable");
  });

  it("should redact newly added sensitive keys and nested variants", () => {
    const logger = createLogger();

    logger.info(
      {
        access_token: "secret-access",
        refreshToken: "secret-refresh",
        nested: {
          private_key: "secret-private",
          signingSecret: "secret-signing",
          webhook_secret: "secret-webhook",
          "svix-signature": "secret-svix",
        },
        deep: {
          level2: {
            masterKey: "secret-master",
            encryption_key: "secret-encrypt",
          },
        },
      },
      "test new keys",
    );

    const [event] = drainedEvents;
    const nested = event?.nested as Record<string, unknown>;
    const deep = event?.deep as { level2: Record<string, unknown> };
    expect(event?.access_token).toBe("[REDACTED]");
    expect(event?.refreshToken).toBe("[REDACTED]");
    expect(nested.private_key).toBe("[REDACTED]");
    expect(nested.signingSecret).toBe("[REDACTED]");
    expect(nested.webhook_secret).toBe("[REDACTED]");
    expect(nested["svix-signature"]).toBe("[REDACTED]");
    expect(deep.level2.masterKey).toBe("[REDACTED]");
    expect(deep.level2.encryption_key).toBe("[REDACTED]");
  });

  it("should redact TMS webhook signature and secret headers", () => {
    const logger = createLogger();

    logger.info(
      {
        headers: {
          "x-phraseapp-signature": "phrase-sig",
          "event-signature": "smartling-sig",
          "x-secret": "lokalise-secret",
          "x-hyperlocalise-webhook-secret": "crowdin-secret",
          "x-hyperlocalise-signature-256": "internal-sig",
          "x-provider-signature-256": "provider-sig",
        },
      },
      "test tms headers",
    );

    const headers = drainedEvents[0]?.headers as Record<string, unknown>;
    expect(headers["x-phraseapp-signature"]).toBe("[REDACTED]");
    expect(headers["event-signature"]).toBe("[REDACTED]");
    expect(headers["x-secret"]).toBe("[REDACTED]");
    expect(headers["x-hyperlocalise-webhook-secret"]).toBe("[REDACTED]");
    expect(headers["x-hyperlocalise-signature-256"]).toBe("[REDACTED]");
    expect(headers["x-provider-signature-256"]).toBe("[REDACTED]");
  });

  it("should redact TMS webhook signature and secret keys at top level and nested", () => {
    const logger = createLogger();

    logger.info({
      "x-phraseapp-signature": "top-phrase",
      nested: {
        "event-signature": "nested-smartling",
      },
    });

    const [event] = drainedEvents;
    const nested = event?.nested as Record<string, unknown>;
    expect(event?.["x-phraseapp-signature"]).toBe("[REDACTED]");
    expect(nested["event-signature"]).toBe("[REDACTED]");
  });

  it("should redact fields that name a customer, a file or a repository", () => {
    createLogger()
      .child({ repositoryFullName: "acme/site" })
      .info({
        organizationId: "org_1",
        organizationSlug: "acme",
        nested: { sourcePath: "acme/launch.json", sourceFileId: "file_1" },
      });

    expect(JSON.stringify(drainedEvents)).not.toContain("acme");
    expect(drainedEvents[0]).toMatchObject({
      organizationId: "org_1",
      organizationSlug: "[REDACTED]",
      nested: { sourceFileId: "file_1" },
    });
  });

  it("should log an error without query values, links, addresses or the provider's answer", () => {
    const cause = new Error("anna@example.com is not a member");
    const error = Object.assign(new Error("Failed query: select $1\nparams: Anna", { cause }), {
      json: { text: "Anna" },
      response: { status: 404, url: "https://api.github.com/repos/acme/site" },
    });
    const logger = createLogger();
    logger.warn({ err: error }, "failed");
    logger.warn({ error: error.message }, "failed");
    logger.warn({ error: "GET https://api.github.com/repos/acme/site: 404" }, "failed");

    const text = JSON.stringify(drainedEvents);
    expect(text).not.toMatch(/anna|acme/i);
    expect(drainedEvents[0]?.err).toMatchObject({
      message: "Failed query: select $1",
      responseStatus: 404,
      responseHost: "api.github.com",
      cause: { message: "<email> is not a member" },
    });
    expect(drainedEvents[2]?.error).toBe("GET <url> 404");
  });

  it("should log errors that cause each other, and the code of a thrown object", () => {
    const error = new Error("first");
    error.cause = new Error("second", { cause: error });

    createLogger().warn({ err: error }, "failed");
    expect(drainedEvents[0]?.err).toMatchObject({ cause: { message: "second" } });
    expect(safeErrorForLog(error).message).toBe("first");
    expect(serializeErrorForLog({ code: "not_found", name: "Anna" })).toEqual({
      error: "unknown error",
      code: "not_found",
    });
  });
});
