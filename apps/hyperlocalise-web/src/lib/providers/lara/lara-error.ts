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
import {
  MachineTranslationError,
  type MachineTranslationErrorCode,
} from "@/lib/providers/machine-translation/machine-translation-error";

export type LaraErrorCode = Exclude<MachineTranslationErrorCode, "mt_quota_exceeded">;

/** Its message never holds what Lara wrote, which can quote the source text. */
export class LaraError extends MachineTranslationError {
  constructor(
    code: LaraErrorCode,
    message: string,
    details: { statusCode?: number; retryAfterMs?: number } = {},
  ) {
    super(code, message, details);
    this.name = "LaraError";
  }
}
