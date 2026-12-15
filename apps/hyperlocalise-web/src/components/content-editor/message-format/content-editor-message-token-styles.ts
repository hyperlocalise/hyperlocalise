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
export type ContentEditorMessageTokenVisualKind =
  | "icu"
  | "placeholder"
  | "pound"
  | "tag"
  | "markup"
  | "error";

export function contentEditorMessageTokenToneClass(kind: ContentEditorMessageTokenVisualKind) {
  switch (kind) {
    case "icu":
      return "border-category-3-border bg-category-3-muted text-category-3";
    case "placeholder":
      return "border-category-1-border bg-category-1-muted text-category-1";
    case "pound":
      return "border-success-border bg-success-muted text-success";
    case "tag":
      return "border-border bg-skeleton text-foreground";
    case "markup":
      return "border-destructive-border bg-destructive-muted text-destructive";
    case "error":
      return "rounded-md bg-destructive-muted text-destructive";
  }
}

export const contentEditorMessageTokenMissingClass =
  "border-category-3-border bg-category-3-muted text-category-3";
