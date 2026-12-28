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
import { useQueries } from "@tanstack/react-query";
import type { ComponentProps } from "react";

import { ContentEditorGroupVariantsCell } from "@/components/content-editor/groups/content-editor-workspace-group-variants";
import { useHasGroupTranslationVariants } from "@/components/content-editor/groups/use-content-editor-group-variants";
import {
  useContentEditorSegmentTarget,
  useContentEditorSegmentTargetQueryOptionsFactory,
} from "@/components/content-editor/project-file/use-content-editor-segment-target";
import { ContentEditorWorkspaceNewStringsNotice } from "@/components/content-editor/queue/content-editor-new-strings-notice";
import { cn } from "@/lib/primitives/cn";
import { ContentEditorMultilingualTable } from "@/packages/content-editor/translating-all-languages/all-languages-table";
import {
  ContentEditorMultilingualKeyPluralCell,
  type ContentEditorMultilingualPluralCellNeeds,
} from "@/packages/content-editor/translating-all-languages/plural-cell";
import { keyPluralFormsForLocale } from "@/packages/content-editor/translating-all-languages/plural-forms-of-locale";
import {
  ContentEditorMultilingualCell,
  type ContentEditorMultilingualCellNeeds,
} from "@/packages/content-editor/translating-all-languages/translation-cell";

import { useWordCompletionSource } from "../editor/word-completion/use-word-completion-source";
import {
  multilingualCellKey,
  multilingualTargetInput,
  type ContentEditorMultilingualConfig,
} from "./content-editor-multilingual-config";

type WithConfig<Needs> = Needs & { config: ContentEditorMultilingualConfig };

/** All languages, with each cell's translation loaded as it scrolls into view. */
export function ContentEditorWorkspaceMultilingualTable({
  config,
  ...props
}: WithConfig<
  Omit<
    ComponentProps<typeof ContentEditorMultilingualTable>,
    "config" | "notice" | "renderCell" | "renderPluralCell"
  >
>) {
  return (
    <ContentEditorMultilingualTable
      {...props}
      config={config}
      notice={<ContentEditorWorkspaceNewStringsNotice />}
      renderCell={(cell) => <GroupedTranslationCell {...cell} config={config} />}
      renderPluralCell={(cell) => <PluralCell {...cell} config={config} />}
    />
  );
}

function GroupedTranslationCell(props: WithConfig<ContentEditorMultilingualCellNeeds>) {
  const divergent = useHasGroupTranslationVariants(props.segment, props.locale);
  if (!divergent) return <TranslationCell {...props} />;
  const dimmed = !props.active && props.highlight !== "all" && props.highlight !== "variants";
  return (
    <div
      className={cn(
        "row-span-full flex h-full w-full items-center px-2 transition-opacity",
        // oxlint-disable-next-line hyperlocalise/no-faded-content -- People asked to look at the other cells.
        dimmed && "opacity-35",
      )}
    >
      <ContentEditorGroupVariantsCell
        segment={props.segment}
        locale={props.locale}
        active={props.active}
        onActivate={props.onActivate}
        onClose={() => props.onFinish()}
      />
    </div>
  );
}

function TranslationCell(props: WithConfig<ContentEditorMultilingualCellNeeds>) {
  const { config, segment, locale, pending, active } = props;
  const saved = useContentEditorSegmentTarget({
    ...multilingualTargetInput(config, segment, locale),
    enabled: !pending,
    priority: active,
  });
  const completion = useWordCompletionSource({
    organizationSlug: config.organizationSlug,
    projectId: config.projectId,
    segmentId: segment.id,
    targetLocale: locale,
    queueLocale: segment.targetLocale,
  });
  return (
    <ContentEditorMultilingualCell
      {...props}
      saved={saved}
      cellKey={multilingualCellKey(config, segment, locale)}
      completion={completion}
    />
  );
}

function PluralCell(props: WithConfig<ContentEditorMultilingualPluralCellNeeds>) {
  const { config, locale, pending, active } = props;
  const forms = keyPluralFormsForLocale(props.forms, locale, config.sourceLocale);
  const queryOptions = useContentEditorSegmentTargetQueryOptionsFactory();
  const saved = useQueries({
    queries: forms.map((form) =>
      queryOptions({
        ...multilingualTargetInput(config, form, locale),
        enabled: !pending,
        priority: active,
      }),
    ),
  });
  return (
    <ContentEditorMultilingualKeyPluralCell
      {...props}
      forms={forms}
      saved={saved}
      cellKeyOf={(form) => multilingualCellKey(config, form, locale)}
    />
  );
}
