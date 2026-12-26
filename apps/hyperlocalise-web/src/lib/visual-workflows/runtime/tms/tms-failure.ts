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

import { LokaliseApiError } from "@/lib/providers/adapters/lokalise/lokalise-api";
import { PhraseTmsApiError } from "@/lib/providers/adapters/phrase/phrase-tms-api";
import { SmartlingApiError } from "@/lib/providers/adapters/smartling/smartling-api";

import type { VisualTmsProvider } from "../../schema/types";
import type { VisualWorkflowNodeExecutionResult } from "../execution-result";
import { TMS_NAMES } from "./open-tms-session";
import { TmsWorkError } from "./tms-work";

const MAX_REASON_CHARS = 300;

/** The sentence a TMS gives for a refusal. Each one puts it in another place. */
function refusalReason(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const record = body as {
    response?: { errors?: Array<{ message?: unknown }> };
    error?: { message?: unknown };
    errorDescription?: unknown;
    message?: unknown;
  };
  const reason = [
    record.response?.errors?.find((entry) => entry.message)?.message,
    record.error?.message,
    record.errorDescription,
    record.message,
  ].find((entry): entry is string => typeof entry === "string" && entry.trim().length > 0);
  return reason
    ? reason
        .trim()
        .replace(/[.!]+$/, "")
        .slice(0, MAX_REASON_CHARS)
    : null;
}

/** What a step says when the TMS refuses its request. */
export function tmsFailure(
  provider: VisualTmsProvider,
  error: unknown,
): Extract<VisualWorkflowNodeExecutionResult, { ok: false }> {
  const name = TMS_NAMES[provider];
  const fail = (code: string, message: string) =>
    ({ ok: false, error: { code, message } }) as const;

  if (error instanceof TmsWorkError) return fail(error.code, error.message);
  if (
    error instanceof SmartlingApiError ||
    error instanceof PhraseTmsApiError ||
    error instanceof LokaliseApiError
  ) {
    const { status } = error;
    if (status === 401) {
      return fail(
        `${provider}_auth_invalid`,
        `${name} rejected the connection. Reconnect ${name} in Integrations.`,
      );
    }
    if (status === 403) {
      return fail(
        `${provider}_forbidden`,
        provider === "lokalise"
          ? // Connections made before the app asked for files and tasks lack these scopes.
            "Lokalise did not allow this. Reconnect Lokalise in Integrations to give access to files and tasks, and check your rights in the project."
          : `Your ${name} account cannot do this in the project.`,
      );
    }
    if (status === 404) {
      return fail(`${provider}_not_found`, `${name} did not find the project, file, or job.`);
    }
    const reason = refusalReason(error.responseBody);
    return fail(
      `${provider}_request_failed`,
      `${name} refused the request (HTTP ${status})${reason ? `: ${reason}` : ""}.`,
    );
  }
  return fail(`${provider}_request_failed`, `The request to ${name} did not finish.`);
}
