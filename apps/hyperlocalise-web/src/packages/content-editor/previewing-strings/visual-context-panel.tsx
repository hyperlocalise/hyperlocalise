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
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { ArrowSquareOutIcon, ImagesIcon, PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ImageLightbox } from "@/components/ui/image-lightbox/image-lightbox";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { formatPercentDone, percentOf } from "@/lib/primitives/percent-done";
import { cn } from "@/lib/primitives/cn";
import { UploadDropzone, type SentBytes } from "@/components/ui/upload-dropzone";
import type {
  ContentEditorVisualContext,
  ContentEditorVisualContextScreenshot,
} from "@/packages/strings/describing-strings/visual-context";
import { VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES } from "@/packages/strings/describing-strings/visual-context";

import { contentEditorVisualContextPanelMessages } from "./visual-context-panel.messages";

const VISUAL_CONTEXT_UPLOAD_ACCEPT = "image/png,image/jpeg,image/webp";
const VISUAL_CONTEXT_UPLOAD_MAX_MB = VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES / (1024 * 1024);

function VisualContextSkeleton() {
  return (
    <Rows spacing="1.5u">
      <Skeleton shape="round" height={3} width={32} />
      <Skeleton width="full" aspectRatio="9/16" />
    </Rows>
  );
}

function VisualContextScreenshotPreview({
  screenshot,
  alt,
}: {
  screenshot: ContentEditorVisualContextScreenshot;
  alt: string;
}) {
  return (
    <>
      <img
        src={screenshot.imageUrl}
        alt={alt}
        className="block h-auto w-full"
        loading="lazy"
        decoding="async"
      />
      {screenshot.markers.map((marker, index) => (
        <span
          key={`${screenshot.id}-${index}`}
          // oxlint-disable-next-line hyperlocalise/semantic-colors -- The screenshot shows through.
          className="pointer-events-none absolute rounded-sm border-2 border-success-solid bg-success-solid/15 inset-ring inset-ring-white/35"
          style={{
            left: `${marker.left}%`,
            top: `${marker.top}%`,
            width: `${marker.width}%`,
            height: `${marker.height}%`,
          }}
        />
      ))}
    </>
  );
}

/** Renders the app's link to where a screenshot's strings are tagged. */
export type ScreenshotTagsLinkRenderer = (props: {
  screenshotId: string;
  className: string;
  children: ReactNode;
}) => ReactNode;

function VisualContextScreenshotCard({
  screenshot,
  renderEditTagsLink,
}: {
  screenshot: ContentEditorVisualContextScreenshot;
  renderEditTagsLink?: ScreenshotTagsLinkRenderer;
}) {
  const intl = useIntl();
  const alt =
    screenshot.name ??
    intl.formatMessage(contentEditorVisualContextPanelMessages.screenshotAltFallback);
  const editTagsLink = (className: string) =>
    renderEditTagsLink?.({
      screenshotId: screenshot.id,
      className,
      children: (
        <>
          <PencilSimpleIcon className="size-3.5" />
          <FormattedMessage {...contentEditorVisualContextPanelMessages.editTags} />
        </>
      ),
    });

  return (
    <figure className="overflow-hidden rounded-xl border border-border bg-background">
      {screenshot.name || screenshot.figmaUrl || renderEditTagsLink ? (
        <figcaption className="flex items-center gap-2 border-b border-border px-3 py-(--editor-item-py-tight) text-xs text-muted-foreground">
          <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
            {screenshot.name}
          </Text>
          {editTagsLink(
            "inline-flex shrink-0 items-center gap-1 font-medium text-foreground hover:underline",
          )}
          {screenshot.figmaUrl ? (
            <a
              href={screenshot.figmaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground hover:underline"
            >
              <FormattedMessage {...contentEditorVisualContextPanelMessages.openInFigma} />
              <ArrowSquareOutIcon className="size-3.5" />
            </a>
          ) : null}
        </figcaption>
      ) : null}
      <ImageLightbox
        alt={alt}
        imageUrl={screenshot.imageUrl}
        markers={screenshot.markers}
        title={screenshot.name}
        headerActions={editTagsLink(
          "inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-white hover:bg-white/10",
        )}
        trigger={
          <div className="group relative bg-muted">
            <VisualContextScreenshotPreview screenshot={screenshot} alt={alt} />
            <div className="pointer-events-none absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/10 group-focus-visible:bg-black/10" />
          </div>
        }
      />
    </figure>
  );
}

const VISUAL_CONTEXT_UPLOAD_TYPES = new Set(VISUAL_CONTEXT_UPLOAD_ACCEPT.split(","));

/**
 * One-line "Add screenshot" row for a string with no screenshot yet. Click it to pick a
 * file or drop one onto it.
 */
export function ContentEditorVisualContextAddRow({
  isUploading = false,
  onUpload,
}: {
  isUploading?: boolean;
  onUpload: (file: File, onSent?: SentBytes) => void | Promise<void>;
}) {
  const intl = useIntl();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOver, setIsOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentPercent, setSentPercent] = useState<number | null>(null);

  function accept(file: File | undefined) {
    if (!file) {
      return;
    }
    if (!VISUAL_CONTEXT_UPLOAD_TYPES.has(file.type)) {
      setError(intl.formatMessage(contentEditorVisualContextPanelMessages.invalidFile));
      return;
    }
    if (file.size > VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES) {
      setError(intl.formatMessage(contentEditorVisualContextPanelMessages.fileTooLarge));
      return;
    }
    setError(null);
    setSentPercent(null);
    void Promise.resolve(
      onUpload(file, (sent, total) => setSentPercent(percentOf(sent, total))),
    ).catch(() =>
      setError(intl.formatMessage(contentEditorVisualContextPanelMessages.uploadFailed)),
    );
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setIsOver(false);
    if (!isUploading) {
      accept(event.dataTransfer.files[0]);
    }
  }

  return (
    <Box minWidth="0" flexSize="grow">
      <button
        type="button"
        disabled={isUploading}
        className={cn(
          "relative touch-area flex w-full items-center gap-1.5 rounded-md border border-dashed border-border px-2 py-1 text-start text-xs text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground disabled:opacity-60",
          isOver && "border-primary bg-primary-muted text-foreground",
        )}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={handleDrop}
      >
        {isUploading ? (
          <Spinner size="sm" />
        ) : (
          <PlusIcon className="size-3.5 shrink-0" aria-hidden />
        )}
        <Text tagName="span" lineClamp={1} size="inherit">
          {isUploading && sentPercent !== null && sentPercent < 100 ? (
            <FormattedMessage
              {...contentEditorVisualContextPanelMessages.uploadingPercent}
              values={{ percent: formatPercentDone(intl, sentPercent) }}
            />
          ) : isUploading ? (
            <FormattedMessage {...contentEditorVisualContextPanelMessages.uploading} />
          ) : (
            <FormattedMessage {...contentEditorVisualContextPanelMessages.addScreenshot} />
          )}
        </Text>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={VISUAL_CONTEXT_UPLOAD_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          accept(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
      />
      {error ? (
        <Box tagName="p" textSize="xsmall" textTone="critical" paddingTop="0.5u" role="alert">
          {error}
        </Box>
      ) : null}
    </Box>
  );
}

export function ContentEditorVisualContextPanel({
  visualContext,
  isLoading = false,
  showPanel = false,
  canUpload = false,
  isUploading = false,
  onUpload,
  renderEditTagsLink,
  bare = false,
}: {
  visualContext?: ContentEditorVisualContext;
  isLoading?: boolean;
  showPanel?: boolean;
  canUpload?: boolean;
  isUploading?: boolean;
  onUpload?: (file: File, onSent?: SentBytes) => void | Promise<void>;
  /**
   * Link to a screenshot's edit mode on the project Screenshots page. Pass it only to
   * people who may upload; linguists keep a read-only view here.
   */
  renderEditTagsLink?: ScreenshotTagsLinkRenderer;
  /** Renders only the body, for a caller that draws the section around it. */
  bare?: boolean;
}) {
  const intl = useIntl();

  if (!showPanel) {
    return null;
  }

  const screenshots = visualContext?.screenshots ?? [];
  const showDropzone = Boolean(canUpload && onUpload);
  const isEmpty = !isLoading && screenshots.length === 0;

  const body = isEmpty ? (
    showDropzone && onUpload ? (
      <ContentEditorVisualContextAddRow isUploading={isUploading} onUpload={onUpload} />
    ) : (
      <Text size="small" lineHeight="relaxed" tone="subtle">
        <FormattedMessage {...contentEditorVisualContextPanelMessages.empty} />
      </Text>
    )
  ) : (
    <Rows spacing="2u">
      {isLoading ? (
        <VisualContextSkeleton />
      ) : (
        <Rows spacing="1u">
          {screenshots.map((screenshot) => (
            <VisualContextScreenshotCard
              key={screenshot.id}
              screenshot={screenshot}
              renderEditTagsLink={renderEditTagsLink}
            />
          ))}
        </Rows>
      )}

      {showDropzone && onUpload ? (
        <UploadDropzone
          accept={VISUAL_CONTEXT_UPLOAD_ACCEPT}
          compact
          disabled={isUploading}
          dropTitle={intl.formatMessage(contentEditorVisualContextPanelMessages.dropOver)}
          failedTitle={intl.formatMessage(contentEditorVisualContextPanelMessages.uploadFailed)}
          hint={intl.formatMessage(contentEditorVisualContextPanelMessages.dropHint)}
          idleTitle={intl.formatMessage(contentEditorVisualContextPanelMessages.dropIdle)}
          invalidTitle={intl.formatMessage(contentEditorVisualContextPanelMessages.invalidFile)}
          maxMb={VISUAL_CONTEXT_UPLOAD_MAX_MB}
          tooBigTitle={intl.formatMessage(contentEditorVisualContextPanelMessages.fileTooLarge)}
          wide
          onUpload={onUpload}
        />
      ) : null}
    </Rows>
  );

  if (bare) {
    return body;
  }

  return (
    <Box
      tagName="section"
      overflow="hidden"
      borderRadius="panel"
      border="standard"
      background="canvas"
    >
      <div className="flex items-center gap-2 border-b border-border px-3.5 py-(--editor-item-py)">
        <ImagesIcon className="size-4 shrink-0 text-muted-foreground" />
        <Title
          tagName="h3"
          minWidth="0"
          flexSize="grow"
          typographyRole="group-title"
          tone="content"
        >
          <FormattedMessage {...contentEditorVisualContextPanelMessages.title} />
        </Title>
      </div>
      <div className="px-3.5 py-(--editor-panel-py)">{body}</div>
    </Box>
  );
}
