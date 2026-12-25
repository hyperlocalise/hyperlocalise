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
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { Box } from "@/components/ui/layout/box";
import { ImageIcon, ArrowClockwiseIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Title } from "@/components/ui/typography";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { ImageGenerationLoadingCard } from "@/components/ui/image-generation-loading-card";
import { useImageGenerationReveal } from "@/components/ui/use-image-generation-reveal";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Language } from "@/components/ui/language";
import { useImageNaturalSize } from "@/packages/content-editor/showing-files/use-image-natural-size";
import { ContentEditorSegmentKeyMeta } from "@/packages/strings/describing-strings/string-key";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorImagePreview } from "@/packages/content-editor/showing-files/image-preview";

function isImageMode(segment: ContentEditorSegment) {
  return segment.contentKind === "image_file" || segment.contentKind === "image_url";
}

export const ContentEditorEditorImageSourceSection = observer(
  function ContentEditorEditorImageSourceSection({
    segment,
    showKey = true,
    canEdit,
    isBusy,
    onTreatAsImage,
    onRegenerate,
  }: {
    segment: ContentEditorSegment;
    showKey?: boolean;
    canEdit: boolean;
    isBusy?: boolean;
    onTreatAsImage?: (treatAsImage: boolean) => void;
    onRegenerate?: () => void;
  }) {
    const intl = useIntl();
    const showTreatToggle = Boolean(
      onTreatAsImage &&
      segment.contentKind !== "image_file" &&
      (segment.contentKind === "image_url" || segment.looksLikeImageUrl),
    );
    const treatAsImage = segment.contentKind === "image_url";
    const previewSrc =
      segment.contentKind === "image_file"
        ? segment.sourceAssetUrl
        : treatAsImage
          ? (segment.sourceAssetUrl ?? segment.sourceText)
          : null;

    return (
      <Rows tagName="section" spacing="1.5u">
        <Rows spacing="0.5u">
          {showKey ? (
            <ContentEditorSegmentKeyMeta segmentKey={segment.key} sourcePath={segment.sourcePath} />
          ) : null}
          <Title tagName="h3" typographyRole="label-title" tone="subtle">
            <FormattedMessage
              {...contentEditorEditorPanelMessages.sourceHeading}
              values={{ locale: <Language locale={segment.sourceLocale} show="code" /> }}
            />
          </Title>
        </Rows>

        {isImageMode(segment) || treatAsImage ? (
          <ContentEditorImagePreview
            src={previewSrc}
            alt={intl.formatMessage(contentEditorEditorPanelMessages.imageSourceAlt)}
            emptyLabel={intl.formatMessage(contentEditorEditorPanelMessages.imageSourceEmpty)}
          />
        ) : (
          <p className="break-all text-pretty text-base leading-relaxed text-foreground lg:text-lg">
            <MessageText text={segment.sourceText} />
          </p>
        )}

        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          {showTreatToggle ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant={treatAsImage ? "secondary" : "outline"}
                    size="xs"
                    disabled={!canEdit || isBusy}
                    onClick={() => onTreatAsImage?.(!treatAsImage)}
                  />
                }
              >
                <ImageIcon className="size-3" aria-hidden />
                <FormattedMessage
                  {...(treatAsImage
                    ? contentEditorEditorPanelMessages.treatAsText
                    : contentEditorEditorPanelMessages.treatAsImage)}
                />
              </TooltipTrigger>
              <TooltipContent>
                {intl.formatMessage(contentEditorEditorPanelMessages.treatAsImageTitle)}
              </TooltipContent>
            </Tooltip>
          ) : null}

          {isImageMode(segment) && onRegenerate ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              pending={isBusy}
              disabled={!canEdit}
              onClick={onRegenerate}
            >
              <ArrowClockwiseIcon className="size-3" aria-hidden data-icon="inline-start" />
              <FormattedMessage {...contentEditorEditorPanelMessages.regenerateImage} />
            </Button>
          ) : null}
        </Row>
      </Rows>
    );
  },
);

export const ContentEditorEditorImageTargetSection = observer(
  function ContentEditorEditorImageTargetSection({
    segment,
    canEdit,
    isBusy,
    isGenerating,
    isLoading,
    onUpload,
    onRegenerate,
  }: {
    segment: ContentEditorSegment;
    canEdit: boolean;
    isBusy?: boolean;
    isGenerating?: boolean;
    isLoading?: boolean;
    onUpload?: (file: File) => void;
    onRegenerate?: () => void;
  }) {
    const intl = useIntl();
    const previewSrc =
      segment.targetAssetUrl ??
      (segment.contentKind === "image_url" && /^https?:\/\//i.test(segment.targetText)
        ? segment.targetText
        : null);
    const generationReveal = useImageGenerationReveal({
      generating: Boolean(isGenerating),
      src: previewSrc,
    });
    const sourceSize = useImageNaturalSize(
      generationReveal.showLoader
        ? (segment.sourceAssetUrl ?? (isImageMode(segment) ? segment.sourceText : null))
        : null,
    );

    return (
      <Rows tagName="section" spacing="1.5u">
        <Title tagName="h3" typographyRole="label-title" tone="subtle">
          <FormattedMessage
            {...contentEditorEditorPanelMessages.targetHeading}
            values={{ locale: <Language locale={segment.targetLocale} show="code" /> }}
          />
        </Title>

        {generationReveal.showLoader ? (
          <ImageGenerationLoadingCard
            width={sourceSize?.width}
            height={sourceSize?.height}
            maxHeight="20rem"
            revealSrc={generationReveal.revealSrc}
            revealAlt={intl.formatMessage(contentEditorEditorPanelMessages.imageTargetAlt)}
            onRevealComplete={generationReveal.onRevealComplete}
          />
        ) : isLoading ? (
          <Box
            display="flex"
            minHeight="section"
            alignX="center"
            alignY="center"
            border="standard"
            borderStyle="dashed"
            textTone="subtle"
          >
            <Spinner size="lg" />
          </Box>
        ) : (
          <ContentEditorImagePreview
            src={previewSrc}
            alt={intl.formatMessage(contentEditorEditorPanelMessages.imageTargetAlt)}
            emptyLabel={intl.formatMessage(contentEditorEditorPanelMessages.imageTargetEmpty)}
          />
        )}

        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          {onRegenerate ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              pending={isBusy}
              disabled={!canEdit}
              onClick={onRegenerate}
            >
              <ArrowClockwiseIcon className="size-3" aria-hidden data-icon="inline-start" />
              <FormattedMessage {...contentEditorEditorPanelMessages.regenerateImage} />
            </Button>
          ) : null}

          {onUpload ? (
            <label
              className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded-sm border border-input bg-background px-2.5 text-xs font-medium shadow-resting transition-colors hover:bg-accent-muted hover:text-accent-foreground ${
                !canEdit || isBusy ? "pointer-events-none opacity-50" : ""
              }`}
            >
              <UploadSimpleIcon className="size-3" aria-hidden />
              <FormattedMessage {...contentEditorEditorPanelMessages.uploadImage} />
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                disabled={!canEdit || isBusy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    onUpload(file);
                  }
                  event.currentTarget.value = "";
                }}
              />
            </label>
          ) : null}
        </Row>
      </Rows>
    );
  },
);
