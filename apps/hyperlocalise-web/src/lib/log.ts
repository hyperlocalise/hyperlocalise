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
import { initLogger, log as evlog } from "evlog";
import type { DrainFn, LogLevel, LoggerConfig } from "evlog";

import { readLogContext } from "@/lib/log-context-source";
import { safeLogText } from "@/lib/safe-error-log-fields";
import { errorToLogObject, isError } from "@/lib/serialize-error-for-log";

export { serializeErrorForLog } from "@/lib/serialize-error-for-log";

const isProduction = process.env.NODE_ENV === "production";
const LOG_LEVELS = new Set<LogLevel>(["debug", "info", "warn", "error"]);
const REDACTED = "[REDACTED]";

/**
 * Sensitive keys that should be redacted from logs.
 */
export const REDACTION_PATHS = [
  "apiKey",
  "*.apiKey",
  "email",
  "*.email",
  "plainKey",
  "*.plainKey",
  "token",
  "*.token",
  "accessToken",
  "*.accessToken",
  "access_token",
  "*.access_token",
  "refreshToken",
  "*.refreshToken",
  "refresh_token",
  "*.refresh_token",
  "secret",
  "*.secret",
  "clientSecret",
  "*.clientSecret",
  "client_secret",
  "*.client_secret",
  "password",
  "*.password",
  "passphrase",
  "*.passphrase",
  "credential",
  "*.credential",
  "ciphertext",
  "*.ciphertext",
  "iv",
  "*.iv",
  "authTag",
  "*.authTag",
  "authorization",
  "*.authorization",
  "headerValue",
  "*.headerValue",
  "cookie",
  "*.cookie",
  "privateKey",
  "*.privateKey",
  "private_key",
  "*.private_key",
  "webhookSecret",
  "*.webhookSecret",
  "webhook_secret",
  "*.webhook_secret",
  "signingSecret",
  "*.signingSecret",
  "signing_secret",
  "*.signing_secret",
  "masterKey",
  "*.masterKey",
  "master_key",
  "*.master_key",
  "encryptionKey",
  "*.encryptionKey",
  "encryption_key",
  "*.encryption_key",
  "keyHash",
  "*.keyHash",
  "key_hash",
  "*.key_hash",
  "personalAccessToken",
  "*.personalAccessToken",
  '["x-api-key"]',
  '*.["x-api-key"]',
  "x-api-key",
  '["x-workos-signature"]',
  '*.["x-workos-signature"]',
  "x-workos-signature",
  '["x-hub-signature-256"]',
  '*.["x-hub-signature-256"]',
  "x-hub-signature-256",
  '["x-slack-signature"]',
  '*.["x-slack-signature"]',
  "x-slack-signature",
  '["svix-signature"]',
  '*.["svix-signature"]',
  "svix-signature",
  "headers.authorization",
  "headers.cookie",
  'headers["x-api-key"]',
  "headers.x-api-key",
  'headers["x-workos-signature"]',
  "headers.x-workos-signature",
  'headers["x-hub-signature-256"]',
  "headers.x-hub-signature-256",
  'headers["x-slack-signature"]',
  "headers.x-slack-signature",
  'headers["svix-signature"]',
  "headers.svix-signature",
  '["x-phraseapp-signature"]',
  '*.["x-phraseapp-signature"]',
  "x-phraseapp-signature",
  "*.x-phraseapp-signature",
  '["event-signature"]',
  '*.["event-signature"]',
  "event-signature",
  "*.event-signature",
  '["x-secret"]',
  '*.["x-secret"]',
  "x-secret",
  "*.x-secret",
  '["x-hyperlocalise-webhook-secret"]',
  '*.["x-hyperlocalise-webhook-secret"]',
  "x-hyperlocalise-webhook-secret",
  "*.x-hyperlocalise-webhook-secret",
  '["x-hyperlocalise-signature-256"]',
  '*.["x-hyperlocalise-signature-256"]',
  "x-hyperlocalise-signature-256",
  "*.x-hyperlocalise-signature-256",
  '["x-provider-signature-256"]',
  '*.["x-provider-signature-256"]',
  "x-provider-signature-256",
  "*.x-provider-signature-256",
  'headers["x-phraseapp-signature"]',
  "headers.x-phraseapp-signature",
  'headers["event-signature"]',
  "headers.event-signature",
  'headers["x-secret"]',
  "headers.x-secret",
  'headers["x-hyperlocalise-webhook-secret"]',
  "headers.x-hyperlocalise-webhook-secret",
  'headers["x-hyperlocalise-signature-256"]',
  "headers.x-hyperlocalise-signature-256",
  'headers["x-provider-signature-256"]',
  "headers.x-provider-signature-256",
];

const REDACTION_KEYS = new Set(
  REDACTION_PATHS.map((path) => path.split(".").at(-1)?.toLowerCase()).filter(
    (key): key is string => Boolean(key),
  ),
);

/**
 * Fields that name a customer, their people, files or repositories. Log the record's ID instead:
 * these are redacted only so that a mistake doesn't reach the logs.
 */
const NAME_KEYS = new Set(
  [
    "accountLogin",
    "branch",
    "branchName",
    "displayName",
    "fileName",
    "filePath",
    "firstName",
    "fullName",
    "imageName",
    "lastName",
    "organizationName",
    "organizationSlug",
    "originalFilename",
    "outputFile",
    "projectName",
    "repositoryFullName",
    "repositoryName",
    "sourceFilename",
    "sourcePath",
    "stringKey",
    "teamName",
    "teamSlug",
    "workspaceName",
    "workspaceSlug",
  ].map((key) => key.toLowerCase()),
);

/** Fields that hold an error message someone already took out of its error. */
const MESSAGE_KEYS = new Set(["cause", "causemessage", "err", "error", "errormessage", "message"]);

type LogBindings = Record<string, unknown>;
type LogInput = string | Error | LogBindings;
type LogMethod = (input: LogInput, messageOrContext?: unknown, ...args: unknown[]) => void;

export type Logger = {
  child: (bindings: LogBindings) => Logger;
  debug: LogMethod;
  error: LogMethod;
  info: LogMethod;
  warn: LogMethod;
};

function logLevelFromEnv(value: string | undefined): LogLevel {
  return LOG_LEVELS.has(value as LogLevel) ? (value as LogLevel) : "info";
}

function initializeLogger(config: Pick<LoggerConfig, "drain" | "silent"> = {}) {
  initLogger({
    env: {
      service: "hyperlocalise-web",
      // Previews run with NODE_ENV=production too.
      environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
    },
    minLevel: logLevelFromEnv(process.env.LOG_LEVEL),
    pretty: !isProduction,
    redact: {
      paths: REDACTION_PATHS,
      builtins: false,
      replacement: REDACTED,
    },
    ...config,
  });
}

initializeLogger();

export function configureLoggerForTest(config: { drain?: DrainFn; silent?: boolean }) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("configureLoggerForTest must not be called in production");
  }
  initializeLogger(config);
}

function isRecord(value: unknown): value is LogBindings {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (isError(value)) {
    return sanitizeValue(errorToLogObject(value), seen);
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, seen));
  }

  if (!isRecord(value)) {
    return value;
  }

  if (seen.has(value)) {
    return "[Circular]";
  }
  seen.add(value);

  const sanitized: LogBindings = {};
  for (const [key, nestedValue] of Object.entries(value)) {
    sanitized[key] = sanitizeField(key.toLowerCase(), nestedValue, seen);
  }

  seen.delete(value);
  return sanitized;
}

function sanitizeField(key: string, value: unknown, seen: WeakSet<object>): unknown {
  if (REDACTION_KEYS.has(key) || (typeof value === "string" && NAME_KEYS.has(key))) {
    return REDACTED;
  }
  return typeof value === "string" && MESSAGE_KEYS.has(key)
    ? safeLogText(value)
    : sanitizeValue(value, seen);
}

function sanitizeRecord(value: LogBindings): LogBindings {
  return sanitizeValue(value) as LogBindings;
}

function mergeLogContext(bindings: LogBindings, input: LogInput, messageOrContext?: unknown) {
  const event: LogBindings = { ...bindings };

  if (typeof input === "string") {
    event.message = input;
    if (isRecord(messageOrContext)) {
      Object.assign(event, sanitizeValue(messageOrContext));
    } else if (isError(messageOrContext)) {
      event.error = sanitizeValue(messageOrContext);
    } else if (messageOrContext !== undefined) {
      event.value = sanitizeValue(messageOrContext);
    }
    return event;
  }

  if (isError(input)) {
    event.error = sanitizeValue(input);
    if (typeof messageOrContext === "string") {
      event.message = messageOrContext;
    } else if (isRecord(messageOrContext)) {
      Object.assign(event, sanitizeValue(messageOrContext));
    }
    return event;
  }

  Object.assign(event, sanitizeValue(input));
  if (typeof messageOrContext === "string") {
    event.message = messageOrContext;
  } else if (isRecord(messageOrContext)) {
    Object.assign(event, sanitizeValue(messageOrContext));
  }
  return event;
}

function emit(level: LogLevel, bindings: LogBindings, input: LogInput, messageOrContext?: unknown) {
  evlog[level](mergeLogContext({ ...readLogContext(), ...bindings }, input, messageOrContext));
}

/**
 * Structural logger shape compatible with the Chat SDK `Logger` interface.
 * Kept local so `@/lib/log` never imports `chat` — that package uses Node
 * `async_hooks` and must not enter the Workflow DevKit sandbox bundle.
 */
export type ChatSdkLogger = {
  child: (prefix: string) => ChatSdkLogger;
  debug: (message: string, ...args: unknown[]) => void;
  error: (message: string, ...args: unknown[]) => void;
  info: (message: string, ...args: unknown[]) => void;
  warn: (message: string, ...args: unknown[]) => void;
};

export function createChatLogger(prefix?: string): ChatSdkLogger {
  const base = createLogger(prefix);
  return {
    child: (subPrefix) => createChatLogger(prefix ? `${prefix}:${subPrefix}` : subPrefix),
    debug: (msg, ...args) => base.debug(String(msg), { args }),
    error: (msg, ...args) => base.error(String(msg), { args }),
    info: (msg, ...args) => base.info(String(msg), { args }),
    warn: (msg, ...args) => base.warn(String(msg), { args }),
  };
}

export function createLogger(prefix?: string): Logger {
  const bindings = prefix ? { prefix } : {};

  return {
    child: (childBindings) =>
      createBoundLogger({
        ...bindings,
        ...sanitizeRecord(childBindings),
      }),
    debug: (input, messageOrContext) => emit("debug", bindings, input, messageOrContext),
    error: (input, messageOrContext) => emit("error", bindings, input, messageOrContext),
    info: (input, messageOrContext) => emit("info", bindings, input, messageOrContext),
    warn: (input, messageOrContext) => emit("warn", bindings, input, messageOrContext),
  };
}

function createBoundLogger(bindings: LogBindings): Logger {
  return {
    child: (childBindings) =>
      createBoundLogger({
        ...bindings,
        ...sanitizeRecord(childBindings),
      }),
    debug: (input, messageOrContext) => emit("debug", bindings, input, messageOrContext),
    error: (input, messageOrContext) => emit("error", bindings, input, messageOrContext),
    info: (input, messageOrContext) => emit("info", bindings, input, messageOrContext),
    warn: (input, messageOrContext) => emit("warn", bindings, input, messageOrContext),
  };
}
