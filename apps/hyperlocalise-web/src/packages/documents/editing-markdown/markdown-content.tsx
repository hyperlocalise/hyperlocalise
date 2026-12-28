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
import { useCallback, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { useIntl } from "react-intl";

import { ImageLightbox } from "@/components/ui/image-lightbox/image-lightbox";
import { cn } from "@/lib/primitives/cn";

import { addingImagesMessages } from "./adding-images/adding-images.messages";
import { markdownEditorMessages } from "./markdown-editor.messages";
import type { ParsedMarkdownMention } from "./mention-links";
import { useMentionReader } from "./mention-reader";
import { isMentionClick, useMentionClicks } from "./mentioning/open-mention";
import { createReaderMentionsExtension } from "./mentioning/reader-mentions";
import {
  useImageButtonExtensions,
  useImageButtons,
  type OpenedImage,
} from "./showing-markdown/image-buttons";
import { imageButtonStyles, markdownTextStyles } from "./showing-markdown/markdown-styles";
import { useMarkdownValue } from "./showing-markdown/use-markdown-value";

/**
 * Shows markdown that people wrote as formatted text. For a reply from an agent, use
 * `MessageResponse`.
 */
export function MarkdownContent({
  value,
  className,
  contentClassName,
  ariaLabel,
  onOpenMention,
  openImages = false,
}: {
  value: string;
  className?: string;
  contentClassName?: string;
  ariaLabel?: string;
  onOpenMention?: (mention: ParsedMarkdownMention) => void;
  /** Opens an image at full size when someone clicks it. */
  openImages?: boolean;
}) {
  const intl = useIntl();
  const resolvedAriaLabel =
    ariaLabel ?? intl.formatMessage(markdownEditorMessages.markdownContentAria);
  const onOpenMentionRef = useRef(onOpenMention);
  onOpenMentionRef.current = onOpenMention;
  const openMention = useCallback((mention: ParsedMarkdownMention) => {
    onOpenMentionRef.current?.(mention);
  }, []);
  const rootRef = useRef<HTMLDivElement>(null);
  // Kept while the viewer closes, so that it does not empty on its way out.
  const [openedImage, setOpenedImage] = useState<OpenedImage | null>(null);
  const [isImageOpen, setIsImageOpen] = useState(false);
  const openImage = useCallback((image: OpenedImage) => {
    setOpenedImage(image);
    setIsImageOpen(true);
  }, []);
  const intlRef = useRef(intl);
  intlRef.current = intl;
  const getImageLabel = useCallback(
    (alt: string) =>
      alt
        ? intlRef.current.formatMessage(addingImagesMessages.openNamedImage, { name: alt })
        : intlRef.current.formatMessage(addingImagesMessages.openImage),
    [],
  );
  const readerId = useMentionReader();
  const baseExtensions = useImageButtonExtensions(openImages, getImageLabel);
  const extensions = useMemo(
    () => [...baseExtensions, createReaderMentionsExtension(readerId)],
    [baseExtensions, readerId],
  );

  const editor = useEditor({
    extensions,
    content: value,
    contentType: "markdown",
    editable: false,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: cn(markdownTextStyles, openImages && imageButtonStyles, contentClassName),
        "aria-label": resolvedAriaLabel,
      },
      handleClick: (_view, _pos, event) => isMentionClick(event),
    },
  });

  useMarkdownValue(editor, value);
  useMentionClicks(rootRef, editor, openMention);
  useImageButtons(rootRef, editor, openImages ? openImage : null);

  if (!editor) {
    return (
      <div
        className={cn(className, contentClassName)}
        role="status"
        aria-busy="true"
        aria-label={resolvedAriaLabel}
      />
    );
  }

  return (
    <div ref={rootRef} className={className}>
      <EditorContent editor={editor} />
      {openedImage ? (
        <ImageLightbox
          imageUrl={openedImage.src}
          alt={openedImage.alt || intl.formatMessage(addingImagesMessages.image)}
          open={isImageOpen}
          onOpenChange={setIsImageOpen}
        />
      ) : null}
    </div>
  );
}

/** Shows a saved description in a box, or says that there is none. */
export function MarkdownPreview({
  value,
  className,
  contentClassName,
  emptyMessage,
  variant = "default",
  onOpenMention,
  openImages,
}: {
  value: string;
  className?: string;
  contentClassName?: string;
  emptyMessage?: string;
  variant?: "default" | "minimal";
  onOpenMention?: (mention: ParsedMarkdownMention) => void;
  /** Opens an image at full size when someone clicks it. */
  openImages?: boolean;
}) {
  const intl = useIntl();
  const resolvedEmptyMessage =
    emptyMessage ?? intl.formatMessage(markdownEditorMessages.noDescription);
  const previewAriaLabel = intl.formatMessage(markdownEditorMessages.taskDescriptionPreviewAria);
  const isMinimal = variant === "minimal";

  if (!value.trim()) {
    return (
      <div
        className={cn(
          isMinimal
            ? "px-0 py-1 text-sm text-muted-foreground"
            : "rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground",
          className,
        )}
      >
        {resolvedEmptyMessage}
      </div>
    );
  }

  return (
    <MarkdownContent
      value={value}
      className={cn(isMinimal ? undefined : "rounded-lg border border-border bg-muted", className)}
      contentClassName={cn(
        isMinimal ? "px-0 py-1 text-foreground" : "min-h-[5rem]",
        contentClassName,
      )}
      ariaLabel={previewAriaLabel}
      onOpenMention={onOpenMention}
      openImages={openImages}
    />
  );
}
