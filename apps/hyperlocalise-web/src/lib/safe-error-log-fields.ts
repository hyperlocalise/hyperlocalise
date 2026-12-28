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
/** Longer text is cut before the patterns below run over it. */
const MAX_SCANNED_LENGTH = 4_000;
const MAX_STACK_FRAMES = 8;
/** Causes can point back at each other. */
const MAX_CAUSE_DEPTH = 3;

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

/**
 * An error message without the parts that are known to hold customers' data: Drizzle's query
 * parameters, the text JSON.parse quotes, email addresses, and links, which carry workspace and
 * repository names.
 */
export function safeLogText(text: string): string {
  const cleaned = text
    .split("\nparams:")[0]!
    .slice(0, MAX_SCANNED_LENGTH)
    .replace(/"[^]*"(?:\.\.\.)? is not valid JSON/, "the text is not valid JSON")
    .replace(/https?:\/\/[^\s"'<>)]+/g, "<url>")
    .replace(/[^\s@<>"'(]+@[^\s@<>"')]+\.[a-z]{2,}/gi, "<email>");
  return cleaned.length > MAX_MESSAGE_LENGTH ? `${cleaned.slice(0, MAX_MESSAGE_LENGTH)}…` : cleaned;
}

function safeMessage(error: Error): string | undefined {
  if (MESSAGE_QUOTES_INPUT.has(error.name) || isPostgresError(error)) {
    return undefined;
  }
  return safeLogText(error.message);
}

/**
 * One line that says why something failed: the message, or the error's name when its message
 * quotes customers' text.
 */
export function safeErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return safeMessage(error) ?? [error.name, errorCode(error)].filter(Boolean).join(" ");
  }
  return typeof error === "string" ? safeLogText(error) : "unknown error";
}

/** Where an error was thrown, without the first line, which repeats the message. */
export function safeStack(error: Error): string | undefined {
  return (
    error.stack
      ?.split("\n")
      .filter((line) => /^\s+at /.test(line))
      .slice(0, MAX_STACK_FRAMES)
      .join("\n") || undefined
  );
}

/** A copy of an error that a library can log as it is. */
export function safeErrorForLog(error: Error, causeDepth = 0): Error {
  const safe = new Error(safeErrorMessage(error));
  safe.name = error.name;
  safe.stack = [`${safe.name}: ${safe.message}`, safeStack(error)].filter(Boolean).join("\n");
  if (error.cause instanceof Error && causeDepth < MAX_CAUSE_DEPTH) {
    safe.cause = safeErrorForLog(error.cause, causeDepth + 1);
  }
  return safe;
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
    errorStack: safeStack(error),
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
