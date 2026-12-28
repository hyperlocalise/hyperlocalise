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
import type { ContentEditorTmSegmentRef } from "@/packages/strings/describing-strings/string-types";

/** One text of a memory entry: the source or its translation in one language. */
export type ContentEditorTmSegmentRecord = {
  id: string;
  locale: string;
  text: string;
  isSource: boolean;
  version?: number;
};

export type ContentEditorTmSegment = {
  source: ContentEditorTmSegmentRecord;
  records: ContentEditorTmSegmentRecord[];
};

/** How the app reads and changes one entry of a translation memory. */
export interface ContentEditorTmSegmentRequests {
  /** The language being translated, whose text the dialog opens with. */
  targetLocale: () => string | undefined;
  load: (ref: ContentEditorTmSegmentRef) => Promise<ContentEditorTmSegment>;
  save: (
    ref: ContentEditorTmSegmentRef,
    input: {
      sourceText: string;
      records: { id: string; text: string; expectedVersion: number }[];
    },
  ) => Promise<void>;
  removeRecord: (ref: ContentEditorTmSegmentRef, recordId: string) => Promise<void>;
}
