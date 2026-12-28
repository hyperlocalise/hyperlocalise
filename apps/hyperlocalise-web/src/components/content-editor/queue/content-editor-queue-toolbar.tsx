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
import { useCallback, useMemo, useState, type ComponentProps } from "react";
import { useIntl } from "react-intl";

import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { ViewToolbarStore } from "@/components/ui/view-toolbar-store";
import {
  isCatQueueFilterEmpty,
  queueSearchSupportsMatchOptions,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type { ContentEditorFilteredExportFormat } from "@/lib/projects/content-editor/content-editor-filtered-export";
import { contentEditorQueueFilterCategoryMessages as messages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import type { ContentEditorQueueFilters } from "@/packages/content-editor/filtering-strings/filter-fields";
import { ContentEditorQueueFilterMenu } from "@/packages/content-editor/filtering-strings/filter-menu";
import { filterNameMessages } from "@/packages/content-editor/filtering-strings/filter-names.messages";
import {
  contentEditorQueueFilterValues,
  contentEditorQueueSortValues,
  isQueueTagSearchEnabled,
  type ContentEditorQueueFilter,
  type ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import type { CatBilingualImportHandler } from "@/packages/content-editor/importing-and-exporting/bilingual-import";
import type { ContentEditorFindReplaceHandlers } from "@/packages/content-editor/replacing-text/find-replace";
import { ContentEditorStringsToolbar } from "@/packages/content-editor/using-toolbar/strings-toolbar";

import { ContentEditorOverflowMenu } from "./content-editor-overflow-menu";
import { ContentEditorViewMenu } from "./content-editor-view-menu";
import {
  ContentEditorWorkspaceQueueFilterRegistration,
  useContentEditorWorkspaceTagSearch,
} from "./content-editor-workspace-queue-filters";

/** The toolbar with the project's filters and tags, and the menus of the open file. */
export const ContentEditorQueueToolbar = observer(function ContentEditorQueueToolbar({
  queueFilter = "all",
  onQueueFilterChange,
  availableQueueFilters = contentEditorQueueFilterValues,
  queueSort = "file_order",
  onQueueSortChange,
  availableQueueSorts = contentEditorQueueSortValues,
  queueFilterQualifier,
  onQueueFilterQualifierChange,
  queueAdvanced,
  onQueueAdvancedChange,
  providerKind,
  organizationSlug,
  projectId,
  onDownloadFilteredView,
  onCopyTranslation,
  onImportBilingualFile,
  findReplace,
  ...toolbar
}: Omit<
  ComponentProps<typeof ContentEditorStringsToolbar>,
  | "tagSearch"
  | "wholeWord"
  | "onWholeWordChange"
  | "regex"
  | "onRegexChange"
  | "filterMenu"
  | "viewMenu"
  | "moreMenu"
  | "onShowAllStrings"
> & {
  queueFilter?: ContentEditorQueueFilter;
  onQueueFilterChange?: (filter: ContentEditorQueueFilter) => void;
  availableQueueFilters?: ContentEditorQueueFilter[];
  queueSort?: ContentEditorQueueSort;
  onQueueSortChange?: (sort: ContentEditorQueueSort) => void;
  availableQueueSorts?: ContentEditorQueueSort[];
  queueFilterQualifier?: string;
  onQueueFilterQualifierChange?: (qualifier: string | undefined) => void;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
  onQueueAdvancedChange?: (filter: ContentEditorAdvancedQueueFilter | undefined) => void;
  providerKind?: string | null;
  organizationSlug?: string;
  projectId?: string;
  onDownloadFilteredView?: (format: ContentEditorFilteredExportFormat) => void;
  onCopyTranslation?: (unsavedCount: number) => void;
  onImportBilingualFile?: CatBilingualImportHandler;
  findReplace?: ContentEditorFindReplaceHandlers;
}) {
  const { search = "", onSearchChange } = toolbar;
  const intl = useIntl();
  const workspace = useOptionalCatWorkspace();
  // useState, not useMemo: the React Compiler caches what render reads from a store memoised once.
  const [localToolbar] = useState(() => new ViewToolbarStore());
  const viewToolbar = workspace?.viewToolbar ?? localToolbar;
  const filters = useMemo<ContentEditorQueueFilters>(
    () => ({
      filter: queueFilter,
      qualifier: queueFilterQualifier,
      advanced: queueAdvanced,
    }),
    [queueAdvanced, queueFilter, queueFilterQualifier],
  );
  const applyFilters = useCallback(
    (next: ContentEditorQueueFilters) => {
      onQueueFilterChange?.(next.filter);
      onQueueFilterQualifierChange?.(next.qualifier);
      onQueueAdvancedChange?.(next.advanced);
    },
    [onQueueAdvancedChange, onQueueFilterChange, onQueueFilterQualifierChange],
  );
  const activeFilters = viewToolbar.activeFilters.map((filter) =>
    intl.formatMessage(messages.activeFilter, {
      field: filter.fieldLabel,
      value: filter.valueLabel,
    }),
  );
  const tagSearch = useContentEditorWorkspaceTagSearch({
    enabled: isQueueTagSearchEnabled(providerKind),
    search,
    onSearchChange,
    queueAdvanced,
    onQueueAdvancedChange,
    organizationSlug,
    projectId,
    plainText: queueAdvanced?.regex,
  });
  // The strings of one task ride in the advanced filter.
  const showsOneTask = Boolean(queueAdvanced?.jobId && onQueueAdvancedChange);
  const changeAdvanced = (change: ContentEditorAdvancedQueueFilter) => {
    const next = { ...queueAdvanced, ...change };
    onQueueAdvancedChange?.(isCatQueueFilterEmpty(next) ? undefined : next);
  };

  const hasMatchOptions = onQueueAdvancedChange && queueSearchSupportsMatchOptions(providerKind);

  return (
    <>
      {onQueueFilterChange ? (
        <ContentEditorWorkspaceQueueFilterRegistration
          toolbar={viewToolbar}
          filters={filters}
          availableQueueFilters={availableQueueFilters}
          providerKind={providerKind}
          organizationSlug={organizationSlug}
          projectId={projectId}
          onChange={applyFilters}
        />
      ) : null}
      <ContentEditorStringsToolbar
        {...toolbar}
        tagSearch={tagSearch}
        onShowAllStrings={showsOneTask ? () => changeAdvanced({ jobId: undefined }) : undefined}
        wholeWord={queueAdvanced?.wholeWord}
        onWholeWordChange={
          hasMatchOptions
            ? (wholeWord) => changeAdvanced({ wholeWord: wholeWord || undefined })
            : undefined
        }
        regex={queueAdvanced?.regex}
        onRegexChange={
          hasMatchOptions ? (regex) => changeAdvanced({ regex: regex || undefined }) : undefined
        }
        filterMenu={
          onQueueFilterChange ? <ContentEditorQueueFilterMenu toolbar={viewToolbar} /> : null
        }
        viewMenu={
          <ContentEditorViewMenu
            queueSort={queueSort}
            onQueueSortChange={onQueueSortChange}
            availableQueueSorts={availableQueueSorts}
          />
        }
        moreMenu={
          <ContentEditorOverflowMenu
            filterLabel={
              activeFilters.length > 0
                ? intl.formatList(activeFilters, { type: "unit" })
                : intl.formatMessage(filterNameMessages.filterAll)
            }
            onDownloadFilteredView={onDownloadFilteredView}
            isDownloadingFilteredView={toolbar.isDownloadingFilteredView}
            onCopyTranslation={onCopyTranslation}
            isCopyingTranslation={Boolean(toolbar.copyTranslationProgress)}
            onImportBilingualFile={onImportBilingualFile}
            isImportingBilingualFile={toolbar.isImportingBilingualFile}
            findReplace={findReplace}
          />
        }
      />
    </>
  );
});
