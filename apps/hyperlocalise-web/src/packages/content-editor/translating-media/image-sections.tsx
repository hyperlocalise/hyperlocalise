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
import { ImageIcon, ArrowClockwiseIcon } from "@phosphor-icons/react";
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
import { textHeadingsMessages } from "@/packages/content-editor/writing-translations/text-headings.messages";
import { AskReviewerNote } from "./ask-reviewer-note";
import { translatingMediaMessages } from "./media.messages";
import { UploadMediaButton, type UploadMediaFile } from "./upload-media-file";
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
              {...textHeadingsMessages.sourceHeading}
              values={{ locale: <Language locale={segment.sourceLocale} show="code" /> }}
            />
          </Title>
        </Rows>

        {isImageMode(segment) || treatAsImage ? (
          <ContentEditorImagePreview
            src={previewSrc}
            alt={intl.formatMessage(translatingMediaMessages.imageSourceAlt)}
            emptyLabel={intl.formatMessage(translatingMediaMessages.imageSourceEmpty)}
          />
        ) : (
          <p className="wrap-anywhere text-pretty text-base leading-relaxed text-foreground lg:text-lg">
            <MessageText text={segment.sourceText} />
          </p>
        )}

        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          {showTreatToggle && canEdit ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant={treatAsImage ? "secondary" : "outline"}
                    size="xs"
                    disabled={isBusy}
                    onClick={() => onTreatAsImage?.(!treatAsImage)}
                  />
                }
              >
                <ImageIcon aria-hidden />
                <FormattedMessage
                  {...(treatAsImage
                    ? translatingMediaMessages.treatAsText
                    : translatingMediaMessages.treatAsImage)}
                />
              </TooltipTrigger>
              <TooltipContent>
                {intl.formatMessage(translatingMediaMessages.treatAsImageTitle)}
              </TooltipContent>
            </Tooltip>
          ) : null}

          {isImageMode(segment) && onRegenerate && canEdit ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              pending={isBusy}
              onClick={onRegenerate}
            >
              <ArrowClockwiseIcon aria-hidden data-icon="inline-start" />
              <FormattedMessage {...translatingMediaMessages.regenerateImage} />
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
    canEdit: editable,
    needsReviewer = false,
    isBusy,
    isGenerating,
    isLoading,
    onUpload,
    onRegenerate,
  }: {
    segment: ContentEditorSegment;
    canEdit: boolean;
    /** The translation is approved, and the person cannot approve in its language. */
    needsReviewer?: boolean;
    isBusy?: boolean;
    isGenerating?: boolean;
    isLoading?: boolean;
    onUpload?: UploadMediaFile;
    onRegenerate?: () => void;
  }) {
    const intl = useIntl();
    const canEdit = editable && !needsReviewer;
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
            {...textHeadingsMessages.targetHeading}
            values={{ locale: <Language locale={segment.targetLocale} show="code" /> }}
          />
        </Title>

        {generationReveal.showLoader ? (
          <ImageGenerationLoadingCard
            width={sourceSize?.width}
            height={sourceSize?.height}
            maxHeight="20rem"
            revealSrc={generationReveal.revealSrc}
            revealAlt={intl.formatMessage(translatingMediaMessages.imageTargetAlt)}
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
            alt={intl.formatMessage(translatingMediaMessages.imageTargetAlt)}
            emptyLabel={intl.formatMessage(translatingMediaMessages.imageTargetEmpty)}
          />
        )}

        {editable && needsReviewer ? <AskReviewerNote /> : null}
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          {onRegenerate && canEdit ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              pending={isBusy}
              onClick={onRegenerate}
            >
              <ArrowClockwiseIcon aria-hidden data-icon="inline-start" />
              <FormattedMessage {...translatingMediaMessages.regenerateImage} />
            </Button>
          ) : null}

          {onUpload && canEdit ? (
            <UploadMediaButton
              // Another string has uploads of its own.
              key={segment.id}
              accept="image/png,image/jpeg,image/webp"
              disabled={isBusy}
              onUpload={onUpload}
            >
              <FormattedMessage {...translatingMediaMessages.uploadImage} />
            </UploadMediaButton>
          ) : null}
        </Row>
      </Rows>
    );
  },
);
