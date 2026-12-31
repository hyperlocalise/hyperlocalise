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
import { LinkIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { ProjectFilesIcon, ScreenshotsIcon } from "@/components/ui/app-icons";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { ListToolbar } from "@/components/ui/list-toolbar";
import {
  ViewToolbarActiveFilters,
  ViewToolbarDisplayMenu,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
  type ViewToolbarFilterCategory,
  type ViewToolbarViewItem,
} from "@/components/ui/view-toolbar";
import { activeFiltersOf } from "@/components/ui/view-toolbar-filter-values";
import {
  DEFAULT_GALLERY_QUERY,
  GALLERY_KIND_FILES,
  GALLERY_KINDS,
  GALLERY_SOURCES,
  type GalleryCounts,
  type GalleryKind,
  type GalleryQuery,
} from "@/packages/screenshots/describing-screenshots/gallery";
import type { ProjectScreenshotSort } from "@/packages/screenshots/describing-screenshots/screenshot";
import { SavedViewEditor } from "@/packages/workspace/saving-views/saved-view-editor";
import type { SavedViews } from "@/packages/workspace/saving-views/saved-views-store";
import { ViewToolbarSavedViews } from "@/packages/workspace/saving-views/view-toolbar-saved-views";

import { GALLERY_KIND_LABELS, GALLERY_SOURCE_LABELS } from "./gallery-labels";
import { screenshotsPageMessages as messages } from "./screenshots-page.messages";

type GalleryFilterField = "strings" | "source" | "file";

function filterCategories(
  intl: IntlShape,
  files: readonly string[],
): ViewToolbarFilterCategory<GalleryFilterField>[] {
  return [
    {
      id: "strings",
      label: intl.formatMessage(messages.stringsLabel),
      icon: <LinkIcon className="size-4" aria-hidden />,
      choice: "one",
      options: [
        { value: "unbound", label: intl.formatMessage(messages.filterUnbound) },
        { value: "auto_matches", label: intl.formatMessage(messages.filterAutoMatches) },
        { value: "needs_fix", label: intl.formatMessage(messages.filterNeedsFix) },
      ],
    },
    {
      id: "source",
      label: intl.formatMessage(messages.sourceLabel),
      icon: <UploadSimpleIcon className="size-4" aria-hidden />,
      choice: "one",
      options: GALLERY_SOURCES.map((source) => ({
        value: source,
        label: intl.formatMessage(GALLERY_SOURCE_LABELS[source]),
      })),
    },
    ...(files.length > 0
      ? [
          {
            id: "file" as const,
            label: intl.formatMessage(messages.fileLabel),
            icon: <ProjectFilesIcon className="size-4" aria-hidden />,
            choice: "one" as const,
            options: files.map((file) => ({ value: file, label: file })),
          },
        ]
      : []),
  ];
}

/** What the query becomes with a field's value, or without one. */
function queryWith(field: GalleryFilterField, value: string | null): Partial<GalleryQuery> {
  switch (field) {
    case "strings":
      return { filter: (value ?? "all") as GalleryQuery["filter"] };
    case "source":
      return { source: (value ?? "all") as GalleryQuery["source"] };
    case "file":
      return { sourcePath: value };
  }
}

export function GalleryToolbar({
  query,
  onQueryChange,
  files,
  counts,
  savedViews,
  branchPicker,
  actions,
}: {
  query: GalleryQuery;
  onQueryChange: (query: Partial<GalleryQuery>) => void;
  files: string[];
  /** How many items each kind has; null while nobody knows. */
  counts: GalleryCounts | null;
  savedViews?: SavedViews;
  branchPicker?: ReactNode;
  actions: ReactNode;
}) {
  const intl = useIntl();
  const sortItems: Array<{ value: ProjectScreenshotSort; label: string }> = [
    { value: "newest", label: intl.formatMessage(messages.sortNewest) },
    { value: "oldest", label: intl.formatMessage(messages.sortOldest) },
    { value: "name", label: intl.formatMessage(messages.sortName) },
    { value: "most_strings", label: intl.formatMessage(messages.sortMostStrings) },
    { value: "fewest_strings", label: intl.formatMessage(messages.sortFewestStrings) },
  ];
  const categories = filterCategories(intl, files);
  const selected = {
    strings: query.filter === "all" ? [] : [query.filter],
    source: query.source === "all" ? [] : [query.source],
    file: query.sourcePath ? [query.sourcePath] : [],
  };
  const activeFilters = activeFiltersOf(categories, selected);
  const onToggleValue = (field: GalleryFilterField, value: string) =>
    onQueryChange(queryWith(field, selected[field][0] === value ? null : value));

  const kindLabel = (kind: GalleryKind | "all") => {
    const label = intl.formatMessage(kind === "all" ? messages.kindAll : GALLERY_KIND_LABELS[kind]);
    return counts ? `${label} ${intl.formatNumber(counts[kind])}` : label;
  };
  const kindViews: ViewToolbarViewItem[] = [
    { id: "all", kind: "system", label: kindLabel("all"), icon: <ScreenshotsIcon /> },
    ...GALLERY_KINDS.map((kind) => ({
      id: kind,
      kind: "system" as const,
      label: kindLabel(kind),
      icon: <FileKindIcon path={GALLERY_KIND_FILES[kind]} size="small" decorative />,
    })),
  ];
  const showKind = (viewId: string, fromSaved: boolean) => {
    const kind = GALLERY_KINDS.find((known) => known === viewId) ?? "all";
    onQueryChange(fromSaved ? { ...DEFAULT_GALLERY_QUERY, kind } : { kind });
  };

  return (
    <ListToolbar
      views={
        savedViews ? (
          <ViewToolbarSavedViews
            savedViews={savedViews}
            views={kindViews}
            selectedViewId={query.kind}
            onSelectView={showKind}
          />
        ) : (
          <ViewToolbarViews
            views={kindViews}
            selectedViewId={query.kind}
            onSelectView={(kind) => showKind(kind, false)}
          />
        )
      }
      search={{
        value: query.search,
        onChange: (search) => onQueryChange({ search }),
        label: intl.formatMessage(messages.searchLabel),
        placeholder: intl.formatMessage(messages.searchPlaceholder),
      }}
      controls={
        <>
          {branchPicker}
          <ViewToolbarFilterMenu<GalleryFilterField>
            categories={categories}
            selectedValues={selected}
            onToggleValue={onToggleValue}
            activeCount={activeFilters.length}
          />
          <ViewToolbarDisplayMenu
            orderOptions={sortItems}
            orderBy={query.sort}
            onOrderByChange={(sort) => onQueryChange({ sort })}
          />
        </>
      }
      actions={actions}
    >
      {savedViews ? <SavedViewEditor savedViews={savedViews} /> : null}
      <ViewToolbarActiveFilters<GalleryFilterField>
        filters={activeFilters}
        categories={categories}
        selectedValues={selected}
        onToggleValue={onToggleValue}
        onRemove={(field) => onQueryChange(queryWith(field, null))}
        onClearAll={() => onQueryChange({ filter: "all", source: "all", sourcePath: null })}
        variant="page"
      />
    </ListToolbar>
  );
}
