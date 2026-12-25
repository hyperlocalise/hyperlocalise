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

/**
 * No imports: workflow bodies log with these fields too, and their sandbox has no Node builtins.
 */

const MAX_MESSAGE_LENGTH = 500;
const MAX_STACK_FRAMES = 8;

/** Errors whose message quotes the text or value that could not be read. */
const MESSAGE_QUOTES_INPUT = new Set([
  "SyntaxError",
  "ZodError",
  "$ZodError",
  "AI_JSONParseError",
  "AI_TypeValidationError",
  "AI_InvalidToolInputError",
]);

export type SafeErrorLogFields = {
  errorName: string;
  errorMessage?: string;
  errorCode?: string;
  errorStatus?: number;
  causeName?: string;
  causeMessage?: string;
  causeCode?: string;
  /** Where it was thrown, without the first line, which repeats the message. */
  errorStack?: string;
};

function field(error: Error, name: string): unknown {
  return (error as unknown as Record<string, unknown>)[name];
}

/** Postgres errors quote the refused value in their message; their SQLSTATE code does not. */
function isPostgresError(error: Error) {
  const code = field(error, "code");
  return typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) && field(error, "severity") != null;
}

function safeMessage(error: Error): string | undefined {
  if (MESSAGE_QUOTES_INPUT.has(error.name) || isPostgresError(error)) {
    return undefined;
  }
  // Drizzle's message is the query followed by its parameters, which hold customers' text.
  const message = "params" in error ? error.message.split("\nparams:")[0]! : error.message;
  return message.length > MAX_MESSAGE_LENGTH ? `${message.slice(0, MAX_MESSAGE_LENGTH)}…` : message;
}

function errorCode(error: Error): string | undefined {
  const code = field(error, "code");
  return typeof code === "string" ? code : undefined;
}

/**
 * Flat log fields that say why something failed, without the customer text that error messages
 * can quote: query parameters, refused values and the text a parser or model answer choked on.
 */
export function safeErrorLogFields(error: unknown): SafeErrorLogFields {
  if (!(error instanceof Error)) {
    return { errorName: typeof error };
  }
  const status = field(error, "statusCode") ?? field(error, "status");
  const fields: SafeErrorLogFields = {
    errorName: error.name,
    errorMessage: safeMessage(error),
    errorCode: errorCode(error),
    errorStatus: typeof status === "number" ? status : undefined,
    errorStack:
      error.stack
        ?.split("\n")
        .filter((line) => /^\s+at /.test(line))
        .slice(0, MAX_STACK_FRAMES)
        .join("\n") || undefined,
  };
  if (error.cause instanceof Error) {
    fields.causeName = error.cause.name;
    fields.causeMessage = safeMessage(error.cause);
    fields.causeCode = errorCode(error.cause);
  }
  return fields;
}

/**
 * The same fields without any message, for failures whose messages name customers' files or quote
 * what a parser read in them. Log an ID that leads to the stored reason beside them.
 */
export function errorLogFieldsWithoutMessage(
  error: unknown,
): Omit<SafeErrorLogFields, "errorMessage" | "causeMessage"> {
  const {
    errorMessage: _errorMessage,
    causeMessage: _causeMessage,
    ...fields
  } = safeErrorLogFields(error);
  return fields;
}
