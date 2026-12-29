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
import { useCallback, useEffect, useMemo, useRef, type FocusEvent, type ReactNode } from "react";
import type { Editor, Extensions } from "@tiptap/core";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";

import { AddImageButton } from "./adding-images/add-image-button";
import { addingImagesMessages } from "./adding-images/adding-images.messages";
import { useImageUploads } from "./adding-images/use-image-uploads";
import { EditorToolbar } from "./formatting/editor-toolbar";
import { SelectionToolbar } from "./formatting/selection-toolbar";
import { insertingBlocksMessages } from "./inserting-blocks/inserting-blocks.messages";
import {
  createMarkdownSlashCommandExtension,
  type MarkdownSlashCommandConfig,
} from "./slash-menu-extension";
import {
  buildMarkdownSlashCommandItems,
  filterMarkdownSlashCommandItems,
} from "./slash-menu-items";
import { markdownEditorMessages } from "./markdown-editor.messages";
import type { MarkdownImages } from "./markdown-editor.types";
import type { MarkdownSelectionAiConfig } from "@/packages/ai/rewriting-with-ai/rewriting-with-ai.types";
import type { MarkdownMentions, ParsedMarkdownMention } from "./mention-links";
import { useMentionReader } from "./mention-reader";
import { createMarkdownMentionExtension } from "./mentioning/mention-extension";
import { getMentionListLabels, type MentionListLabels } from "./mentioning/mention-list";
import { MentionButton } from "./mentioning/mention-button";
import { isMentionClick, useMentionClicks } from "./mentioning/open-mention";
import { createReaderMentionsExtension } from "./mentioning/reader-mentions";
import { markdownBaseExtensions } from "./showing-markdown/markdown-extensions";
import {
  markdownPlaceholderStyles,
  markdownTextStyles,
  minimalMarkdownTextStyles,
} from "./showing-markdown/markdown-styles";
import { useMarkdownValue } from "./showing-markdown/use-markdown-value";

/** Whether the editor has focus; false while it isn't mounted, when it has no view. */
function editorHasFocus(editor: Editor | null) {
  return Boolean(editor && !editor.isDestroyed && editor.view.hasFocus());
}

function isMarkdownEditorChromeTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(
      target.closest(
        "[data-markdown-slash-menu], [data-markdown-bubble-menu], [data-markdown-toolbar], [data-markdown-mention-menu]",
      ),
    )
  );
}

function useMarkdownEditorExtensions(
  getSlashConfig: () => MarkdownSlashCommandConfig,
  getMentions: () => MarkdownMentions | null,
  getMentionLabels: () => MentionListLabels,
  getPlaceholder: () => string,
) {
  const readerId = useMentionReader();
  return useMemo(
    () =>
      [
        ...markdownBaseExtensions,
        Placeholder.configure({
          placeholder: () => getPlaceholder(),
          emptyEditorClass: "is-editor-empty",
          showOnlyWhenEditable: true,
          showOnlyCurrent: false,
        }),
        createMarkdownSlashCommandExtension(getSlashConfig),
        createMarkdownMentionExtension({ getMentions, getLabels: getMentionLabels }),
        createReaderMentionsExtension(readerId),
      ] as unknown as Extensions,
    [getSlashConfig, getMentions, getMentionLabels, getPlaceholder, readerId],
  );
}

/**
 * Edits a description, a comment or another short text in markdown. For a whole file, use
 * `DocumentEditor`. To show the result, use `MarkdownContent`.
 */
export function MarkdownEditor({
  id,
  value,
  onChange,
  onInitialContent,
  selectionAi,
  onBlur,
  disabled = false,
  className,
  placeholder,
  ariaLabel,
  variant = "default",
  mentions = null,
  images = null,
  imageButton = false,
  footer,
  autoFocus = false,
  onUploadingChange,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  /** Reports normalized content on creation so consumers can establish a clean save baseline. */
  onInitialContent?: (value: string) => void;
  selectionAi?: MarkdownSelectionAiConfig;
  onBlur?: () => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
  /**
   * `default` has a border and a toolbar. `minimal` has neither, for a field inside a form or a
   * card. `compact` is `minimal` at one line high, for replies.
   */
  variant?: "default" | "minimal" | "compact";
  /** Suggests people and issues after @. Leave it out to turn mentions off. */
  mentions?: MarkdownMentions | null;
  /** Lets people paste, drop and upload images. */
  images?: MarkdownImages | null;
  /** Shows a button below the text to add an image, for a variant without a toolbar. */
  imageButton?: boolean;
  /**
   * Stands at the end of a row below the text, such as a Send button. The row starts with buttons to
   * mention someone and to add an image, where those are on.
   */
  footer?: ReactNode;
  /** Puts the cursor after the text, for a field that opens after a click. */
  autoFocus?: boolean;
  /** Tells when an upload starts and ends. Text sent before that would miss the image. */
  onUploadingChange?: (isUploading: boolean) => void;
}) {
  const intl = useIntl();
  const rootRef = useRef<HTMLDivElement>(null);
  const blurCommitScheduledRef = useRef(false);
  const linkPromptOpenRef = useRef(false);
  const editorRef = useRef<Editor | null>(null);
  const {
    failure: uploadFailure,
    isUploading,
    takeImages,
    uploadImageFiles,
  } = useImageUploads(images);
  const onUploadingChangeRef = useRef(onUploadingChange);
  onUploadingChangeRef.current = onUploadingChange;
  useEffect(() => {
    if (!isUploading) {
      return;
    }
    onUploadingChangeRef.current?.(true);
    return () => onUploadingChangeRef.current?.(false);
  }, [isUploading]);
  const onBlurRef = useRef(onBlur);
  onBlurRef.current = onBlur;
  const slashConfigRef = useRef<MarkdownSlashCommandConfig>({
    resolveItems: () => [],
    name: "",
    emptyLabel: "",
  });
  slashConfigRef.current = {
    resolveItems: (query: string) =>
      filterMarkdownSlashCommandItems(
        buildMarkdownSlashCommandItems(intl, {
          uploadImageFiles: images ? uploadImageFiles : null,
        }),
        query,
      ),
    name: intl.formatMessage(insertingBlocksMessages.slashMenuName),
    emptyLabel: intl.formatMessage(insertingBlocksMessages.slashEmpty),
  };
  const mentionsRef = useRef<MarkdownMentions | null>(null);
  mentionsRef.current = mentions;
  const openMention = useCallback((mention: ParsedMarkdownMention) => {
    mentionsRef.current?.onOpen?.(mention);
  }, []);
  const mentionLabels = getMentionListLabels(intl);
  const mentionLabelsRef = useRef(mentionLabels);
  mentionLabelsRef.current = mentionLabels;
  const getSlashConfig = useCallback(() => slashConfigRef.current, []);
  const getMentions = useCallback(() => mentionsRef.current, []);
  const getMentionLabels = useCallback(() => mentionLabelsRef.current, []);
  const resolvedPlaceholder = placeholder ?? intl.formatMessage(markdownEditorMessages.placeholder);
  const placeholderRef = useRef(resolvedPlaceholder);
  placeholderRef.current = resolvedPlaceholder;
  const getPlaceholder = useCallback(() => placeholderRef.current, []);
  const editorExtensions = useMarkdownEditorExtensions(
    getSlashConfig,
    getMentions,
    getMentionLabels,
    getPlaceholder,
  );
  const resolvedAriaLabel =
    ariaLabel ?? intl.formatMessage(markdownEditorMessages.taskDescriptionAria);
  const isMinimal = variant !== "default";
  const minimalMinHeightClassName = variant === "compact" ? "min-h-6" : "min-h-[3rem]";
  const editorContentClassName = cn(
    isMinimal ? minimalMarkdownTextStyles : markdownTextStyles,
    isMinimal ? minimalMinHeightClassName : "min-h-[8rem]",
  );

  const scheduleBlurCommit = useCallback(() => {
    // Root focusout and ProseMirror blur can both fire for one leave; coalesce.
    if (blurCommitScheduledRef.current) {
      return;
    }
    blurCommitScheduledRef.current = true;
    // Defer past slash/bubble menu mount/unmount so a transient body focus
    // during popup open doesn't commit, but a real outside click still does.
    queueMicrotask(() => {
      blurCommitScheduledRef.current = false;
      if (linkPromptOpenRef.current) {
        return;
      }
      if (editorHasFocus(editorRef.current)) {
        return;
      }
      const active = document.activeElement;
      if (rootRef.current?.contains(active)) {
        return;
      }
      if (isMarkdownEditorChromeTarget(active)) {
        return;
      }
      onBlurRef.current?.();
    });
  }, []);

  const editor = useEditor({
    extensions: editorExtensions,
    content: value,
    contentType: "markdown",
    editable: !disabled,
    autofocus: autoFocus ? "end" : false,
    immediatelyRender: false,
    onCreate: ({ editor: activeEditor }) => {
      onInitialContent?.(activeEditor.getMarkdown());
    },
    onUpdate: ({ editor: activeEditor }) => {
      onChange(activeEditor.getMarkdown());
    },
    editorProps: {
      attributes: {
        class: editorContentClassName,
        "aria-label": resolvedAriaLabel,
        ...(disabled ? { "aria-disabled": "true" } : {}),
        ...(id ? { id } : {}),
      },
      handleClick: (_view, _pos, event) => isMentionClick(event),
      handlePaste: (_view, event) => takeImages(editorRef.current, event, event.clipboardData),
      handleDrop: (view, event) => {
        const dropPos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        return takeImages(editorRef.current, event, event.dataTransfer, dropPos);
      },
      handleDOMEvents: {
        blur: () => {
          scheduleBlurCommit();
          return false;
        },
      },
    },
  });

  editorRef.current = editor;

  const handleRootFocusOut = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) {
      return;
    }
    if (isMarkdownEditorChromeTarget(next)) {
      return;
    }
    scheduleBlurCommit();
  };

  useEffect(() => {
    if (!editor) {
      return;
    }

    // Without `false` this counts as an edit, and the page hears that someone typed.
    editor.setEditable(!disabled, false);
  }, [disabled, editor]);

  useEffect(() => {
    if (!editor) {
      return;
    }

    // Placeholder text is read lazily; nudge decorations when it changes.
    editor.view.dispatch(editor.state.tr.setMeta("placeholder", resolvedPlaceholder));
  }, [editor, resolvedPlaceholder]);

  useMarkdownValue(editor, value);
  useMentionClicks(rootRef, editor, openMention);

  if (!editor) {
    return (
      <div
        className={cn(
          isMinimal
            ? minimalMinHeightClassName
            : "min-h-[8rem] rounded-lg border border-border bg-muted",
          !isMinimal && "resize-y overflow-auto",
          className,
        )}
      />
    );
  }

  const addImageButton = images ? (
    <AddImageButton
      disabled={disabled || isUploading}
      onFiles={(files) => void uploadImageFiles(editor, files)}
    />
  ) : null;

  return (
    <div
      ref={rootRef}
      onBlur={handleRootFocusOut}
      aria-busy={isUploading || undefined}
      className={cn(
        "relative",
        isMinimal
          ? variant === "compact"
            ? "[&_.tiptap]:min-h-6"
            : "[&_.tiptap]:min-h-[3rem]"
          : "rounded-lg border border-border bg-muted [&_.tiptap]:min-h-[8rem]",
        markdownPlaceholderStyles,
        className,
      )}
    >
      {!disabled && !isMinimal ? (
        <EditorToolbar
          editor={editor}
          disabled={disabled}
          uploadImageFiles={images ? uploadImageFiles : null}
          isUploadingImage={isUploading}
        />
      ) : null}
      <EditorContent
        editor={editor}
        className={cn(
          isMinimal
            ? minimalMinHeightClassName
            : "max-h-[32rem] min-h-[8rem] resize-y overflow-auto",
        )}
      />
      {footer ? (
        <Box
          display="flex"
          alignX="spaceBetween"
          alignY="center"
          spacing="1u"
          paddingX="1u"
          paddingBottom="1u"
        >
          <Box display="flex" alignY="center" spacing="0.25u">
            {mentions ? <MentionButton editor={editor} disabled={disabled} /> : null}
            {addImageButton}
          </Box>
          <Box display="flex" alignY="center" spacing="1u">
            {footer}
          </Box>
        </Box>
      ) : imageButton ? (
        addImageButton
      ) : null}
      {uploadFailure ? <Box padding="1u">{uploadFailure}</Box> : null}
      {isUploading ? (
        <div
          className="absolute inset-0 z-10 flex items-center justify-center rounded-[inherit] bg-background/70 backdrop-blur-[1px]"
          role="status"
          aria-live="polite"
        >
          <Box
            display="inline-flex"
            alignY="center"
            spacing="1u"
            borderRadius="standard"
            border="standard"
            background="muted"
            paddingX="1.5u"
            paddingY="0.5u"
            textSize="small"
            textTone="subtlest"
            shadow="resting"
          >
            <Spinner />
            <span>{intl.formatMessage(addingImagesMessages.imageUploading)}</span>
          </Box>
        </div>
      ) : null}
      {!disabled ? (
        <SelectionToolbar
          editor={editor}
          selectionAi={selectionAi}
          onLinkPromptOpenChange={(open) => {
            linkPromptOpenRef.current = open;
          }}
        />
      ) : null}
    </div>
  );
}
