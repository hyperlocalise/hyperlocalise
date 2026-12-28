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
import { safeErrorMessage } from "@/lib/safe-error-log-fields";

export type WorkosErrorLogContext = {
  errorName: string;
  errorMessage?: string;
  workosErrorCode?: string;
  workosRequestId?: string;
};

export function serializeWorkosErrorForLog(error: unknown): WorkosErrorLogContext {
  if (!(error instanceof Error)) {
    return { errorName: "unknown_error" };
  }

  const context: WorkosErrorLogContext = {
    errorName: error.name,
    errorMessage: safeErrorMessage(error),
  };

  if ("code" in error && typeof error.code === "string") {
    context.workosErrorCode = error.code;
  }

  if ("requestID" in error && typeof error.requestID === "string") {
    context.workosRequestId = error.requestID;
  }

  return context;
}
