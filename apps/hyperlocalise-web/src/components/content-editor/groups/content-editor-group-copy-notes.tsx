"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { ReactNode } from "react";

import { ContentEditorMergedRowNotes } from "@/packages/content-editor/translating-identical-strings/copy-notes";

import { useContentEditorGroupCopies } from "./use-content-editor-group-variants";

/**
 * The Context section body of a merged row, with the notes of its copies. Other rows show
 * `note` unchanged.
 */
export function ContentEditorMergedRowContext({
  note,
  ...row
}: {
  segmentId?: string;
  occurrenceCount?: number;
  locale?: string;
  /** The row's own note, shown as before while copies share it. */
  note: ReactNode;
}) {
  const { enabled, copies, isLoading, isError } = useContentEditorGroupCopies(row);
  if (!enabled) return note;
  return (
    <ContentEditorMergedRowNotes
      copies={copies}
      isLoading={isLoading}
      isError={isError}
      note={note}
    />
  );
}
