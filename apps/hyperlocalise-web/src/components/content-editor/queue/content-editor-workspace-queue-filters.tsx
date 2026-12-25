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
import { useCallback, useMemo, useState, type ComponentProps, type ReactNode } from "react";

import { advancedQueueFilterSupportsLabels } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { ContentEditorQueueFilterRegistration } from "@/packages/content-editor/filtering-strings/filter-menu";
import { ContentEditorQueueEmptyState } from "@/packages/content-editor/filtering-strings/no-strings";
import { useContentEditorTagSearch } from "@/packages/content-editor/filtering-strings/tag-search";
import type {
  RenderTranslatedByOptions,
  TranslatedByOption,
} from "@/packages/content-editor/filtering-strings/translated-by-options";

import { useContentEditorProjectLabels } from "./use-content-editor-project-labels";
import { useContentEditorTranslatedByOptions } from "./use-content-editor-translated-by-options";

type ProjectScope = { organizationSlug?: string; projectId?: string };

function TranslatedByOptions({
  organizationSlug,
  projectId,
  children,
}: ProjectScope & {
  children: (options: readonly TranslatedByOption[], isLoading: boolean) => ReactNode;
}) {
  const { members, jobs, isLoading } = useContentEditorTranslatedByOptions({
    organizationSlug,
    projectId,
  });
  return children([...members, ...jobs], isLoading);
}

/** Loads the members and jobs of "Translated by" once they are needed. */
export function useRenderTranslatedByOptions({ organizationSlug, projectId }: ProjectScope) {
  return useCallback<RenderTranslatedByOptions>(
    (children) => (
      <TranslatedByOptions organizationSlug={organizationSlug} projectId={projectId}>
        {children}
      </TranslatedByOptions>
    ),
    [organizationSlug, projectId],
  );
}

/** The list's filters, with the project's labels, members and jobs loaded once they are needed. */
export function ContentEditorWorkspaceQueueFilterRegistration({
  organizationSlug,
  projectId,
  ...props
}: ProjectScope &
  Pick<
    ComponentProps<typeof ContentEditorQueueFilterRegistration>,
    "toolbar" | "filters" | "availableQueueFilters" | "providerKind" | "onChange"
  >) {
  const [labelsWanted, setLabelsWanted] = useState(false);
  const { advanced } = props.filters;
  const usesLabels = Boolean(
    advanced?.includeLabelIds?.length || advanced?.excludeLabelIds?.length,
  );
  const labelsQuery = useContentEditorProjectLabels({
    organizationSlug,
    projectId,
    enabled: (labelsWanted || usesLabels) && advancedQueueFilterSupportsLabels(props.providerKind),
  });
  const openLabels = useCallback(() => setLabelsWanted(true), []);
  return (
    <ContentEditorQueueFilterRegistration
      {...props}
      labels={labelsQuery.data}
      labelsLoading={labelsQuery.isLoading}
      onOpenLabels={openLabels}
      renderTranslatedByOptions={useRenderTranslatedByOptions({ organizationSlug, projectId })}
    />
  );
}

/** `tag:` search with the project's tags. */
export function useContentEditorWorkspaceTagSearch({
  organizationSlug,
  projectId,
  ...input
}: ProjectScope &
  Omit<Parameters<typeof useContentEditorTagSearch>[0], "knownTags" | "tagsPending">) {
  // Loaded with the editor, so suggestions are ready when `tag:` is typed.
  const labelsQuery = useContentEditorProjectLabels({
    organizationSlug,
    projectId,
    enabled: input.enabled && Boolean(input.onSearchChange && input.onQueueAdvancedChange),
  });
  const knownTags = useMemo(() => labelsQuery.data?.map((label) => label.id), [labelsQuery.data]);
  return useContentEditorTagSearch({ ...input, knownTags, tagsPending: labelsQuery.isPending });
}

/** What an empty list says, naming the member or job of a "Translated by" filter. */
export function ContentEditorWorkspaceQueueEmptyState({
  organizationSlug,
  projectId,
  ...props
}: ProjectScope &
  Omit<ComponentProps<typeof ContentEditorQueueEmptyState>, "renderTranslatedByOptions">) {
  return (
    <ContentEditorQueueEmptyState
      {...props}
      renderTranslatedByOptions={useRenderTranslatedByOptions({ organizationSlug, projectId })}
    />
  );
}
