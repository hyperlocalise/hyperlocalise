"use client";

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
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
} from "@/packages/strings/describing-strings/string-types";
import type { MultilingualDrafts } from "@/packages/content-editor/keeping-drafts/drafts-store";

import type { CellHighlight } from "./showing-cells/cell-status";

/** What the page allows in All languages, and what happens with a changed translation. */
export interface ContentEditorAllLanguagesConfig {
  sourceLocale: string;
  targetLocales: readonly string[];
  canEdit?: boolean;
  /** Project-wide progress per target locale (0–100), shown in the column headers. */
  localeProgress?: ReadonlyMap<string, { translated: number; approved: number }>;
  onSaveTranslation?: (
    segment: ContentEditorSegment,
    locale: string,
    text: string,
    formatChecks?: readonly ContentEditorFormatCheck[],
  ) => Promise<void>;
  onOpenTranslation?: (segment: ContentEditorSegment, locale: string) => void;
}

/** The saved translation of one string in one language. */
export interface ContentEditorSavedTranslation {
  text: string;
  status?: "draft" | "needs_review" | "approved" | "rejected";
  isApproved?: boolean;
}

/** Loading a saved translation: `data` is undefined until it is known, and null without one. */
export interface ContentEditorSavedTranslationState<Saved = ContentEditorSavedTranslation> {
  data: Saved | null | undefined;
  isPending: boolean;
  isError: boolean;
  refetch: () => unknown;
}

/** The cell a translator opened: its key in the drafts and its saved text. */
export type ContentEditorMultilingualOpenCell = { key: string; text: string };

/** What the table tells each cell, whether for one string or for the forms of a plural. */
export interface ContentEditorMultilingualCellPlace {
  locale: string;
  /** The strings themselves still load, so there is nothing to read yet. */
  pending: boolean;
  drafts: MultilingualDrafts;
  active: boolean;
  highlight: CellHighlight;
  onActivate: () => void;
  onFinish: (direction?: "down" | "next" | "previous") => void;
  onOpenTranslation?: (segment: ContentEditorSegment, locale: string) => void;
}
