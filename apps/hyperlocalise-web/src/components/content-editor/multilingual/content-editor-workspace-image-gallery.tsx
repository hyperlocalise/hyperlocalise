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
import { useMemo, type ComponentProps } from "react";
import { useIntl } from "react-intl";

import { aiCreditExhaustedMessages } from "@/components/billing/ai-credit-exhausted.messages";
import { useContentEditorSegmentTarget } from "@/components/content-editor/project-file/use-content-editor-segment-target";
import { isCatImageFileSegment } from "@/components/content-editor/workspace/content-editor-file-view-capabilities";
import { useAiActionCost } from "@/components/ai-cost/use-ai-action-cost";
import { ContentEditorMultilingualImageGallery } from "@/packages/content-editor/translating-images/image-gallery";
import {
  ContentEditorLocaleImageCard,
  type ContentEditorLocaleImageNeeds,
} from "@/packages/content-editor/translating-images/locale-image-card";

import {
  multilingualTargetInput,
  type ContentEditorMultilingualConfig,
} from "./content-editor-multilingual-config";

async function loadImage(src: string, signal: AbortSignal) {
  const response = await fetch(src, { signal });
  if (!response.ok) throw new Error("Couldn't load the image to edit");
  return response.blob();
}

/** An image in every language, each loaded from the open file. */
export function ContentEditorWorkspaceImageGallery({
  config,
  segments,
  ...props
}: Omit<
  ComponentProps<typeof ContentEditorMultilingualImageGallery>,
  "config" | "loadImage" | "renderImage" | "aiCost"
> & { config: ContentEditorMultilingualConfig }) {
  const images = useMemo(
    () =>
      segments.filter((segment) =>
        isCatImageFileSegment({
          sourcePath: segment.sourcePath,
          contentKind: segment.contentKind,
        }),
      ),
    [segments],
  );
  const makesImages =
    config.canEdit !== false &&
    images.length > 0 &&
    Boolean(config.onRegenerateImage ?? config.onEditImage);
  const aiCost = useAiActionCost("image", { enabled: makesImages });
  return (
    <ContentEditorMultilingualImageGallery
      {...props}
      aiCost={aiCost}
      config={config}
      segments={images}
      loadImage={loadImage}
      renderImage={(image) => <LocaleImage {...image} config={config} />}
    />
  );
}

function LocaleImage({
  config,
  ...image
}: ContentEditorLocaleImageNeeds & { config: ContentEditorMultilingualConfig }) {
  const intl = useIntl();
  const saved = useContentEditorSegmentTarget({
    ...multilingualTargetInput(config, image.segment, image.locale),
    priority: false,
  });
  return (
    <ContentEditorLocaleImageCard
      {...image}
      saved={saved}
      aiCreditExhaustedText={intl.formatMessage(aiCreditExhaustedMessages.exhausted)}
    />
  );
}
