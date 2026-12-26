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

import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import {
  applyLottiePreviewValues,
  buildLottiePreviewValuesFromSegments,
  fetchLottieSourceBytes,
  loadLottiePreviewBase,
} from "@/lib/translation/lottie/lottie-preview-load";

import { ContentEditorLottiePreview } from "@/packages/content-editor/previewing-strings/lottie-preview";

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

  return (
    <ContentEditorLottiePreview
      sourceAnimation={sourcePreview}
      targetAnimation={targetPreview}
      sourceLocale={sourceLocale}
      targetLocale={targetLocale}
      isLoading={isLoading}
    />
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
