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
import type { ContentEditorFormatCheckStatus } from "./string-types";

export type ContentEditorTone = "safe" | "watch" | "risk" | "info";

export function formatCheckTone(status: ContentEditorFormatCheckStatus): ContentEditorTone {
  switch (status) {
    case "pass":
      return "safe";
    case "warn":
      return "watch";
    case "fail":
      return "risk";
    default:
      return "info";
  }
}

export function formatCheckStatusClass(status: ContentEditorFormatCheckStatus) {
  switch (formatCheckTone(status)) {
    case "safe":
      return "text-success";
    case "watch":
      return "text-warning";
    case "risk":
      return "text-destructive";
    default:
      return "text-info";
  }
}
