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
import { ArrowClockwiseIcon, UploadSimpleIcon, VideoIcon } from "@phosphor-icons/react";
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
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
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
              {...contentEditorEditorPanelMessages.sourceHeading}
              values={{ locale: <Language locale={segment.sourceLocale} show="code" /> }}
            />
          </Title>
        </Rows>

        {isVideoMode(segment) || treatAsVideo ? (
          <ContentEditorVideoPreview
            src={previewSrc}
            emptyLabel={intl.formatMessage(contentEditorEditorPanelMessages.videoSourceEmpty)}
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
                    variant={treatAsVideo ? "secondary" : "outline"}
                    size="xs"
                    disabled={!canEdit || isBusy}
                    onClick={() => onTreatAsVideo?.(!treatAsVideo)}
                  />
                }
              >
                <VideoIcon className="size-3" aria-hidden />
                <FormattedMessage
                  {...(treatAsVideo
                    ? contentEditorEditorPanelMessages.treatAsText
                    : contentEditorEditorPanelMessages.treatAsVideo)}
                />
              </TooltipTrigger>
              <TooltipContent>
                {intl.formatMessage(contentEditorEditorPanelMessages.treatAsVideoTitle)}
              </TooltipContent>
            </Tooltip>
          ) : null}

          {isVideoMode(segment) && onRegenerate ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              pending={isBusy}
              disabled={!canEdit}
              onClick={onRegenerate}
            >
              <ArrowClockwiseIcon className="size-3" aria-hidden data-icon="inline-start" />
              <FormattedMessage {...contentEditorEditorPanelMessages.regenerateVideo} />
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
    canEdit,
    isBusy,
    isLoading,
    onUpload,
    onRegenerate,
  }: {
    segment: ContentEditorSegment;
    canEdit: boolean;
    isBusy?: boolean;
    isLoading?: boolean;
    onUpload?: (file: File) => void;
    onRegenerate?: () => void;
  }) {
    const intl = useIntl();
    const previewSrc =
      segment.targetAssetUrl ??
      (segment.contentKind === "video_url" && /^https?:\/\//i.test(segment.targetText)
        ? segment.targetText
        : null);

    return (
      <Rows tagName="section" spacing="1.5u">
        <Title tagName="h3" typographyRole="label-title" tone="subtle">
          <FormattedMessage
            {...contentEditorEditorPanelMessages.targetHeading}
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
            emptyLabel={intl.formatMessage(contentEditorEditorPanelMessages.videoTargetEmpty)}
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
              <FormattedMessage {...contentEditorEditorPanelMessages.regenerateVideo} />
            </Button>
          ) : null}

          {onUpload ? (
            <label
              className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded-sm border border-input bg-background px-2.5 text-xs font-medium shadow-resting transition-colors hover:bg-accent-muted hover:text-accent-foreground ${
                !canEdit || isBusy ? "pointer-events-none opacity-50" : ""
              }`}
            >
              <UploadSimpleIcon className="size-3" aria-hidden />
              <FormattedMessage {...contentEditorEditorPanelMessages.uploadVideo} />
              <input
                type="file"
                accept="video/mp4,.mp4"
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
