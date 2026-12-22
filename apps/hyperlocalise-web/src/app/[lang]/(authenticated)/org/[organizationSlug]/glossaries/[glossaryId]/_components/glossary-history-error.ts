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
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";

const UNAVAILABLE_STATUSES = new Set([401, 403, 404]);
const INVALID_GLOSSARY_HISTORY_CURSOR = "invalid_glossary_history_cursor";
const EXTERNAL_GLOSSARY_HISTORY_UNSUPPORTED = "external_glossary_history_unsupported";

export class GlossaryHistoryRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
  ) {
    super(message);
    this.name = "GlossaryHistoryRequestError";
  }
}

export function toGlossaryHistoryError(error: unknown, fallback: string) {
  if (!(error instanceof GoSvcClientError)) return error;
  return new GlossaryHistoryRequestError(
    error.status ?? 0,
    error.code,
    goSvcErrorMessage(error, fallback),
  );
}

export function isInvalidGlossaryHistoryCursorError(error: unknown) {
  return (
    error instanceof GlossaryHistoryRequestError && error.code === INVALID_GLOSSARY_HISTORY_CURSOR
  );
}

export function isUnavailableGlossaryHistoryError(error: unknown) {
  if (!(error instanceof GlossaryHistoryRequestError)) return false;
  if (isInvalidGlossaryHistoryCursorError(error)) return false;
  return (
    UNAVAILABLE_STATUSES.has(error.status) || error.code === EXTERNAL_GLOSSARY_HISTORY_UNSUPPORTED
  );
}
