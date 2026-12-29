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
import { ArrowClockwiseIcon, VideoIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Title } from "@/components/ui/typography";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Language } from "@/components/ui/language";
import { ContentEditorSegmentKeyMeta } from "@/packages/strings/describing-strings/string-key";
import { textHeadingsMessages } from "@/packages/content-editor/writing-translations/text-headings.messages";
import { AskReviewerNote } from "./ask-reviewer-note";
import { translatingMediaMessages } from "./media.messages";
import { UploadMediaButton, type UploadMediaFile } from "./upload-media-file";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorVideoPreview } from "@/packages/content-editor/showing-files/video-preview";

function isVideoMode(segment: ContentEditorSegment) {
  return segment.contentKind === "video_file" || segment.contentKind === "video_url";
}

export const ContentEditorEditorVideoSourceSection = observer(
  function ContentEditorEditorVideoSourceSection({
    segment,
    showKey = true,
    canEdit,
    isBusy,
    onTreatAsVideo,
    onRegenerate,
  }: {
    segment: ContentEditorSegment;
    showKey?: boolean;
    canEdit: boolean;
    isBusy?: boolean;
    onTreatAsVideo?: (treatAsVideo: boolean) => void;
    onRegenerate?: () => void;
  }) {
    const intl = useIntl();
    const showTreatToggle = Boolean(
      onTreatAsVideo &&
      segment.contentKind !== "video_file" &&
      (segment.contentKind === "video_url" || segment.looksLikeVideoUrl),
    );
    const treatAsVideo = segment.contentKind === "video_url";
    const previewSrc =
      segment.contentKind === "video_file"
        ? segment.sourceAssetUrl
        : treatAsVideo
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

        {isVideoMode(segment) || treatAsVideo ? (
          <ContentEditorVideoPreview
            src={previewSrc}
            emptyLabel={intl.formatMessage(translatingMediaMessages.videoSourceEmpty)}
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
                    variant={treatAsVideo ? "secondary" : "outline"}
                    size="xs"
                    disabled={isBusy}
                    onClick={() => onTreatAsVideo?.(!treatAsVideo)}
                  />
                }
              >
                <VideoIcon aria-hidden />
                <FormattedMessage
                  {...(treatAsVideo
                    ? translatingMediaMessages.treatAsText
                    : translatingMediaMessages.treatAsVideo)}
                />
              </TooltipTrigger>
              <TooltipContent>
                {intl.formatMessage(translatingMediaMessages.treatAsVideoTitle)}
              </TooltipContent>
            </Tooltip>
          ) : null}

          {isVideoMode(segment) && onRegenerate && canEdit ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              pending={isBusy}
              onClick={onRegenerate}
            >
              <ArrowClockwiseIcon aria-hidden data-icon="inline-start" />
              <FormattedMessage {...translatingMediaMessages.regenerateVideo} />
            </Button>
          ) : null}
        </Row>
      </Rows>
    );
  },
);

export const ContentEditorEditorVideoTargetSection = observer(
  function ContentEditorEditorVideoTargetSection({
    segment,
    canEdit: editable,
    needsReviewer = false,
    isBusy,
    isLoading,
    onUpload,
    onRegenerate,
  }: {
    segment: ContentEditorSegment;
    canEdit: boolean;
    /** The translation is approved, and the person cannot approve in its language. */
    needsReviewer?: boolean;
    isBusy?: boolean;
    isLoading?: boolean;
    onUpload?: UploadMediaFile;
    onRegenerate?: () => void;
  }) {
    const intl = useIntl();
    const canEdit = editable && !needsReviewer;
    const previewSrc =
      segment.targetAssetUrl ??
      (segment.contentKind === "video_url" && /^https?:\/\//i.test(segment.targetText)
        ? segment.targetText
        : null);

    return (
      <Rows tagName="section" spacing="1.5u">
        <Title tagName="h3" typographyRole="label-title" tone="subtle">
          <FormattedMessage
            {...textHeadingsMessages.targetHeading}
            values={{ locale: <Language locale={segment.targetLocale} show="code" /> }}
          />
        </Title>

        {isLoading ? (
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
          <ContentEditorVideoPreview
            src={previewSrc}
            sound="translation"
            emptyLabel={intl.formatMessage(translatingMediaMessages.videoTargetEmpty)}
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
              <FormattedMessage {...translatingMediaMessages.regenerateVideo} />
            </Button>
          ) : null}

          {onUpload && canEdit ? (
            <UploadMediaButton
              // Another string has uploads of its own.
              key={segment.id}
              accept="video/mp4,.mp4"
              disabled={isBusy}
              onUpload={onUpload}
            >
              <FormattedMessage {...translatingMediaMessages.uploadVideo} />
            </UploadMediaButton>
          ) : null}
        </Row>
      </Rows>
    );
  },
);
