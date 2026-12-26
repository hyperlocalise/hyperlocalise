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
import { observer } from "mobx-react-lite";
import { createPortal } from "react-dom";

import { useOptionalAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import type { ContentEditorQueueFilter } from "@/packages/content-editor/filtering-strings/queue-filter";
import type { FileCountFilter } from "@/packages/content-editor/showing-file-progress/file-progress";
import { FileProgressBar } from "@/packages/content-editor/showing-file-progress/file-progress-bar";

import { useContentEditorWorkspace } from "../workspace/content-editor-workspace-context";
import {
  useContentEditorFileCounts,
  type ContentEditorFileCountsScope,
} from "./content-editor-file-counts";

const COUNT_FILTERS: readonly string[] = [
  "untranslated",
  "needs_review",
  "reviewed",
  "qa_issues",
  "has_issues",
] satisfies FileCountFilter[];

function isCountFilter(filter: ContentEditorQueueFilter): filter is FileCountFilter {
  return COUNT_FILTERS.includes(filter);
}

/** The progress of the open file, in the app's footer. A vendor's app has no footer. */
export const ContentEditorFileProgressBar = observer(function ContentEditorFileProgressBar({
  scope,
  queueFilter,
  hasQualifier,
  availableQueueFilters,
  onQueueFilterChange,
}: {
  scope: ContentEditorFileCountsScope;
  queueFilter: ContentEditorQueueFilter;
  /** The list shows only some of the strings of its filter, such as one kind of QA issue. */
  hasQualifier: boolean;
  availableQueueFilters: readonly ContentEditorQueueFilter[];
  /** Sets the filter without a qualifier. */
  onQueueFilterChange: (filter: ContentEditorQueueFilter) => void;
}) {
  const store = useContentEditorWorkspace();
  const slot = useOptionalAppShellStore()?.footerFileSlot ?? null;
  const counts = useContentEditorFileCounts(scope, { enabled: slot !== null });
  if (!slot || !counts) {
    return null;
  }

  return createPortal(
    <FileProgressBar
      locale={scope.targetLocale}
      counts={counts}
      activeFilter={!hasQualifier && isCountFilter(queueFilter) ? queueFilter : null}
      canFilterBy={(filter) => availableQueueFilters.includes(filter)}
      onFilterChange={(filter) => {
        const next = filter ?? "all";
        store.queue.setFilter(next);
        onQueueFilterChange(next);
        // The narrow workspace shows one tab at a time.
        store.viewInputs.showCompactPanel("queue");
      }}
    />,
    slot,
  );
});
