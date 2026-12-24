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
import { useQuery } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { useDeferredValue, useMemo } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { contentEditorLottieContextPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import {
  applyLottiePreviewValues,
  buildLottiePreviewValuesFromSegments,
  fetchLottieSourceBytes,
  loadLottiePreviewBase,
} from "@/lib/translation/lottie/lottie-preview-load";
import { Text, Title } from "@/components/ui/typography";
import { Rows } from "@/components/ui/layout/rows";
import { Language } from "@/components/ui/language";

import { ContentEditorLottiePlayer } from "./content-editor-lottie-player";

function ContentEditorLottieContextPanelContent({
  lottieSourceUrl,
  sourcePath,
  sourceLocale,
  targetLocale,
  activeSegmentKey,
  previewSegments,
}: {
  lottieSourceUrl: string;
  sourcePath: string;
  sourceLocale: string;
  targetLocale: string;
  activeSegmentKey?: string;
  previewSegments: ReadonlyArray<{ key: string; sourceText: string; targetText: string }>;
}) {
  const intl = useIntl();

  const sourceValues = buildLottiePreviewValuesFromSegments(previewSegments, "source");
  const targetValues = buildLottiePreviewValuesFromSegments(previewSegments, "target");
  const deferredTargetValues = useDeferredValue(targetValues);

  const sourceBytesQuery = useQuery({
    queryKey: ["cat-lottie-source-bytes", lottieSourceUrl],
    queryFn: () => fetchLottieSourceBytes(lottieSourceUrl),
    staleTime: 60_000,
  });

  const previewBaseQuery = useQuery({
    queryKey: ["cat-lottie-preview-base", lottieSourceUrl, sourcePath, activeSegmentKey],
    queryFn: async () => {
      if (!sourceBytesQuery.data) {
        return null;
      }
      return loadLottiePreviewBase({
        sourceBytes: sourceBytesQuery.data,
        sourcePath,
        activeSegmentKey,
      });
    },
    enabled: Boolean(sourceBytesQuery.data),
    staleTime: 60_000,
  });

  const sourcePreview = useMemo(
    () =>
      previewBaseQuery.data ? applyLottiePreviewValues(previewBaseQuery.data, sourceValues) : null,
    [previewBaseQuery.data, sourceValues],
  );

  const targetPreview = useMemo(
    () =>
      previewBaseQuery.data
        ? applyLottiePreviewValues(previewBaseQuery.data, deferredTargetValues)
        : null,
    [previewBaseQuery.data, deferredTargetValues],
  );

  const isLoading = sourceBytesQuery.isLoading || previewBaseQuery.isLoading;
  const emptyLabel = intl.formatMessage(contentEditorLottieContextPanelMessages.previewUnavailable);

  return (
    <Rows tagName="section" spacing="3u">
      <Rows spacing="0.5u">
        <Title tagName="h3" typographyRole="label-title" tone="subtle">
          <FormattedMessage {...contentEditorLottieContextPanelMessages.title} />
        </Title>
        <Text size="small" lineHeight="relaxed" tone="subtle">
          <FormattedMessage {...contentEditorLottieContextPanelMessages.description} />
        </Text>
      </Rows>

      <Rows spacing="1.5u">
        <figure className="space-y-2">
          <figcaption className="text-xs font-medium text-muted-foreground">
            <FormattedMessage
              {...contentEditorLottieContextPanelMessages.sourcePreview}
              values={{ locale: <Language locale={sourceLocale} show="code" /> }}
            />
          </figcaption>
          <ContentEditorLottiePlayer
            animationData={sourcePreview}
            isLoading={isLoading}
            emptyLabel={emptyLabel}
          />
        </figure>

        <figure className="space-y-2">
          <figcaption className="text-xs font-medium text-muted-foreground">
            <FormattedMessage
              {...contentEditorLottieContextPanelMessages.targetPreview}
              values={{ locale: <Language locale={targetLocale} show="code" /> }}
            />
          </figcaption>
          <ContentEditorLottiePlayer
            animationData={targetPreview}
            isLoading={isLoading}
            emptyLabel={emptyLabel}
          />
        </figure>
      </Rows>
    </Rows>
  );
}

export const ContentEditorLottieContextPanel = observer(function ContentEditorLottieContextPanel({
  activeSegmentKey,
}: {
  activeSegmentKey?: string;
}) {
  const workspace = useOptionalCatWorkspace();
  const lottieSourceUrl = workspace?.fileContext.lottieSourceUrl;

  if (!workspace || !lottieSourceUrl) {
    return null;
  }

  const previewSegments = workspace.queue.segments.map((meta) => {
    const target = workspace.targetState(meta.id);
    return {
      key: meta.key,
      sourceText: meta.sourceText,
      targetText: target?.targetText ?? "",
    };
  });

  return (
    <ContentEditorLottieContextPanelContent
      lottieSourceUrl={lottieSourceUrl}
      sourcePath={workspace.fileContext.sourcePath}
      sourceLocale={workspace.fileContext.sourceLocale}
      targetLocale={workspace.fileContext.targetLocale}
      activeSegmentKey={activeSegmentKey}
      previewSegments={previewSegments}
    />
  );
});
