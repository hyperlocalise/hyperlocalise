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
import {
  CircleNotchIcon,
  ArrowClockwiseIcon,
  UploadSimpleIcon,
  VideoIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ContentEditorSegmentKeyMeta } from "@/components/content-editor/segment/content-editor-segment-key-meta";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";

import { ContentEditorVideoPreview } from "./content-editor-video-preview";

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
      <section className="space-y-3">
        <div className="space-y-1">
          {showKey ? (
            <ContentEditorSegmentKeyMeta segmentKey={segment.key} sourcePath={segment.sourcePath} />
          ) : null}
          <h3 className="text-xs font-medium text-muted-foreground">
            <FormattedMessage
              {...contentEditorEditorPanelMessages.sourceHeading}
              values={{ locale: segment.sourceLocale }}
            />
          </h3>
        </div>

        {isVideoMode(segment) || treatAsVideo ? (
          <ContentEditorVideoPreview
            src={previewSrc}
            emptyLabel={intl.formatMessage(contentEditorEditorPanelMessages.videoSourceEmpty)}
          />
        ) : (
          <p className="break-all text-pretty text-base leading-relaxed text-foreground lg:text-lg">
            {segment.sourceText}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {showTreatToggle ? (
            <Button
              type="button"
              variant={treatAsVideo ? "secondary" : "outline"}
              size="xs"
              disabled={!canEdit || isBusy}
              onClick={() => onTreatAsVideo?.(!treatAsVideo)}
              title={intl.formatMessage(contentEditorEditorPanelMessages.treatAsVideoTitle)}
            >
              <VideoIcon className="size-3" aria-hidden />
              <FormattedMessage
                {...(treatAsVideo
                  ? contentEditorEditorPanelMessages.treatAsText
                  : contentEditorEditorPanelMessages.treatAsVideo)}
              />
            </Button>
          ) : null}

          {isVideoMode(segment) && onRegenerate ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={!canEdit || isBusy}
              onClick={onRegenerate}
            >
              {isBusy ? (
                <CircleNotchIcon className="size-3 animate-spin" aria-hidden />
              ) : (
                <ArrowClockwiseIcon className="size-3" aria-hidden />
              )}
              <FormattedMessage {...contentEditorEditorPanelMessages.regenerateVideo} />
            </Button>
          ) : null}
        </div>
      </section>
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
      <section className="space-y-3">
        <h3 className="text-xs font-medium text-muted-foreground">
          <FormattedMessage
            {...contentEditorEditorPanelMessages.targetHeading}
            values={{ locale: segment.targetLocale }}
          />
        </h3>

        {isLoading ? (
          <div className="flex min-h-40 items-center justify-center border border-dashed border-border text-sm text-muted-foreground">
            <CircleNotchIcon className="size-5 animate-spin" aria-hidden />
          </div>
        ) : (
          <ContentEditorVideoPreview
            src={previewSrc}
            emptyLabel={intl.formatMessage(contentEditorEditorPanelMessages.videoTargetEmpty)}
          />
        )}

        <div className="flex flex-wrap items-center gap-2">
          {onRegenerate ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={!canEdit || isBusy}
              onClick={onRegenerate}
            >
              {isBusy ? (
                <CircleNotchIcon className="size-3 animate-spin" aria-hidden />
              ) : (
                <ArrowClockwiseIcon className="size-3" aria-hidden />
              )}
              <FormattedMessage {...contentEditorEditorPanelMessages.regenerateVideo} />
            </Button>
          ) : null}

          {onUpload ? (
            <label
              className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded border border-input bg-background px-2.5 text-xs font-medium shadow-resting transition-colors hover:bg-accent hover:text-accent-foreground ${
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
        </div>
      </section>
    );
  },
);
