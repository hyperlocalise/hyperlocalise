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
import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { Markdown } from "@tiptap/markdown";
import type { MarkdownImages, MarkdownSelectionAiConfig } from "./markdown-editor.types";
import type { Editor, Extensions } from "@tiptap/core";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";

import { SelectionToolbar } from "./formatting/selection-toolbar";
import { markdownEditorMessages } from "./markdown-editor.messages";
import {
  collectImageFilesFromDataTransfer,
  createMarkdownEditorMappedPosTracker,
  insertMarkdownEditorImage,
  uploadMarkdownEditorImage,
} from "./adding-images/image-upload";
import {
  buildMarkdownSlashCommandItems,
  filterMarkdownSlashCommandItems,
} from "./inserting-blocks/slash-menu-items";
import {
  createMarkdownSlashCommandExtension,
  type MarkdownSlashCommandConfig,
} from "./inserting-blocks/slash-menu-extension";
import { createMarkdownMentionExtension } from "./mentioning/mention-extension";
import {
  parseMentionHref,
  type MarkdownMentions,
  type ParsedMarkdownMention,
} from "./mention-links";
import type { MentionListLabels } from "./mentioning/mention-list";
import { EditorToolbar } from "./formatting/editor-toolbar";

/** Whether the editor has focus; false while it isn't mounted, when it has no view. */
function editorHasFocus(editor: Editor | null) {
  return Boolean(editor && !editor.isDestroyed && editor.view.hasFocus());
}

export type { MarkdownMentions, ParsedMarkdownMention } from "./mention-links";
export { extractMentionIdsFromMarkdown, parseMentionHref } from "./mention-links";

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

const markdownEditorContentClassName = cn(
  "max-w-none px-3 py-2 text-sm text-subtle-foreground focus:outline-none",
  "[&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
  "[&_h1]:mb-3 [&_h1]:mt-5 [&_h1]:font-heading [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:leading-tight [&_h1]:text-foreground",
  "[&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:font-heading [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:leading-tight [&_h2]:text-foreground",
  "[&_h3]:mb-2 [&_h3]:mt-3 [&_h3]:font-heading [&_h3]:text-base [&_h3]:font-semibold [&_h3]:leading-snug [&_h3]:text-foreground",
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:ps-5",
  "[&_ul.markdown-task-list]:my-2 [&_ul.markdown-task-list]:list-none [&_ul.markdown-task-list]:ps-0",
  "[&_ol]:my-2 [&_ol]:list-decimal [&_ol]:ps-5",
  "[&_li]:my-1 [&_li>p]:my-0",
  // TipTap task items render as <li><label><input></label><div><p>…</p></div></li>.
  "[&_li.markdown-task-item]:!flex [&_li.markdown-task-item]:flex-row [&_li.markdown-task-item]:items-start [&_li.markdown-task-item]:gap-2",
  "[&_li.markdown-task-item>label]:mt-0.5 [&_li.markdown-task-item>label]:inline-flex [&_li.markdown-task-item>label]:shrink-0 [&_li.markdown-task-item>label]:items-center",
  "[&_li.markdown-task-item>div]:min-w-0 [&_li.markdown-task-item>div]:flex-1",
  "[&_li.markdown-task-item>div>p]:my-0",
  "[&_blockquote]:my-3 [&_blockquote]:border-s-2 [&_blockquote]:border-border [&_blockquote]:ps-3 [&_blockquote]:text-subtle-foreground",
  "[&_a]:text-foreground [&_a]:underline [&_a]:decoration-border [&_a]:underline-offset-4 [&_a:hover]:decoration-muted-foreground",
  "[&_a[href^='mention:']]:cursor-pointer [&_a[href^='mention:']]:rounded-md [&_a[href^='mention:']]:bg-muted [&_a[href^='mention:']]:px-1 [&_a[href^='mention:']]:py-0.5 [&_a[href^='mention:']]:no-underline [&_a[href^='mention:']]:decoration-transparent",
  "[&_code]:rounded-sm [&_code]:bg-skeleton [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em]",
  "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-skeleton [&_pre]:p-3",
  "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_.tableWrapper]:my-3 [&_.tableWrapper]:overflow-x-auto",
  "[&_table]:w-full [&_table]:border-collapse",
  "[&_:is(th,td)]:border [&_:is(th,td)]:border-border [&_:is(th,td)]:px-2 [&_:is(th,td)]:py-1 [&_:is(th,td)]:text-start [&_:is(th,td)]:align-top",
  "[&_th]:bg-skeleton [&_th]:font-semibold [&_th]:text-foreground",
  "[&_:is(th,td)>p]:my-0",
  "[&_img]:my-3 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-md [&_img]:border [&_img]:border-border",
);

const markdownEditorMinimalContentClassName = cn(
  markdownEditorContentClassName,
  "px-0 py-1 text-foreground",
);

const markdownPlaceholderStyles = cn(
  "[&_.tiptap_p.is-editor-empty:first-child::before]:pointer-events-none",
  "[&_.tiptap_p.is-editor-empty:first-child::before]:float-left",
  "[&_.tiptap_p.is-editor-empty:first-child::before]:h-0",
  "[&_.tiptap_p.is-editor-empty:first-child::before]:text-muted-foreground",
  "[&_.tiptap_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
);

function tryHandleMentionClick(
  event: MouseEvent,
  onOpenMention: ((mention: ParsedMarkdownMention) => void) | undefined,
) {
  const target = event.target;
  if (!(target instanceof Element)) {
    return false;
  }
  const anchor = target.closest("a[href^='mention:']");
  if (!(anchor instanceof HTMLAnchorElement)) {
    return false;
  }
  const href = anchor.getAttribute("href");
  if (!href) {
    return false;
  }
  // Always block browser navigation for mention: links (target=_blank etc.).
  event.preventDefault();
  event.stopPropagation();
  const mention = parseMentionHref(href);
  if (mention) {
    onOpenMention?.(mention);
  }
  return true;
}

const markdownBaseExtensions = [
  StarterKit,
  Link.configure({
    openOnClick: false,
    linkOnPaste: true,
    protocols: ["http", "https", "mailto", "mention"],
    HTMLAttributes: {
      // Mentions are handled in-app; avoid browser opening mention: in a new tab.
      // External http(s) links still navigate via the browser default (same tab).
      target: null,
    },
    isAllowedUri: (url, ctx) => {
      try {
        if (url.startsWith("mention:")) {
          return true;
        }
        return ctx.defaultValidate(url);
      } catch {
        return false;
      }
    },
  }),
  TaskList.configure({
    HTMLAttributes: {
      class: "markdown-task-list",
    },
  }),
  TaskItem.configure({
    nested: true,
    HTMLAttributes: {
      class: "markdown-task-item",
    },
  }),
  Image.configure({
    inline: false,
    allowBase64: false,
  }),
  // Without it a table is read as one paragraph, and saved as one line of text.
  TableKit.configure({ table: { resizable: false, renderWrapper: true } }),
  Markdown,
] as unknown as Extensions;

function useMarkdownEditorExtensions(
  getSlashConfig: () => MarkdownSlashCommandConfig,
  getMentions: () => MarkdownMentions | null,
  getMentionLabels: () => MentionListLabels,
  getPlaceholder: () => string,
) {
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
      ] as unknown as Extensions,
    [getSlashConfig, getMentions, getMentionLabels, getPlaceholder],
  );
}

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
}) {
  const intl = useIntl();
  const rootRef = useRef<HTMLDivElement>(null);
  const blurCommitScheduledRef = useRef(false);
  const linkPromptOpenRef = useRef(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const isUploadingImageRef = useRef(false);
  const onBlurRef = useRef(onBlur);
  onBlurRef.current = onBlur;
  const imagesRef = useRef<MarkdownImages | null>(null);
  imagesRef.current = images;
  const slashConfigRef = useRef<MarkdownSlashCommandConfig>({
    resolveItems: () => [],
    name: "",
    emptyLabel: "",
  });
  const uploadImageFilesRef = useRef<
    (editorInstance: Editor, files: File[], options?: { pos?: number }) => Promise<boolean>
  >(async () => false);
  slashConfigRef.current = {
    resolveItems: (query: string) =>
      filterMarkdownSlashCommandItems(
        buildMarkdownSlashCommandItems(intl, {
          uploadImageFiles: imagesRef.current ? uploadImageFilesRef.current : null,
        }),
        query,
      ),
    name: intl.formatMessage(markdownEditorMessages.slashMenuName),
    emptyLabel: intl.formatMessage(markdownEditorMessages.slashEmpty),
  };
  const mentionsRef = useRef<MarkdownMentions | null>(null);
  mentionsRef.current = mentions;
  const openMention = useCallback((mention: ParsedMarkdownMention) => {
    mentionsRef.current?.onOpen?.(mention);
  }, []);
  const mentionLabels: MentionListLabels = {
    name: intl.formatMessage(markdownEditorMessages.mentionListName),
    empty: intl.formatMessage(markdownEditorMessages.mentionEmpty),
    users: intl.formatMessage(markdownEditorMessages.mentionUsersSection),
    issues: intl.formatMessage(markdownEditorMessages.mentionIssuesSection),
    agent: intl.formatMessage(markdownEditorMessages.mentionAgent),
  };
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
    isMinimal ? markdownEditorMinimalContentClassName : markdownEditorContentClassName,
    isMinimal ? minimalMinHeightClassName : "min-h-[8rem]",
  );

  const scheduleBlurCommit = useCallback((hasEditorFocus: () => boolean) => {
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
      if (hasEditorFocus()) {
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

  const uploadImageFiles = useCallback(
    async (editorInstance: Editor, files: File[], options?: { pos?: number }) => {
      const currentImages = imagesRef.current;
      if (!currentImages || files.length === 0 || isUploadingImageRef.current) {
        return false;
      }
      isUploadingImageRef.current = true;
      setIsUploadingImage(true);
      const insertPosTracker = createMarkdownEditorMappedPosTracker(
        editorInstance,
        options?.pos ?? editorInstance.state.selection.from,
      );
      try {
        for (const file of files) {
          try {
            const uploaded = await uploadMarkdownEditorImage(file, currentImages);
            const alt = file.name.replace(/\.[^.]+$/, "");
            const nextPos = insertMarkdownEditorImage(editorInstance, {
              src: uploaded.url,
              alt: alt || undefined,
              pos: insertPosTracker.getPos(),
            });
            if (typeof nextPos === "number") {
              insertPosTracker.setPos(nextPos);
            }
          } catch (error) {
            const code = error instanceof Error ? error.message : "image_upload_failed";
            if (code === "unsupported_image_type") {
              toast.error(intl.formatMessage(markdownEditorMessages.imageUnsupportedType));
            } else if (code === "image_too_large") {
              toast.error(intl.formatMessage(markdownEditorMessages.imageTooLarge));
            } else {
              toast.error(intl.formatMessage(markdownEditorMessages.imageUploadFailed));
            }
          }
        }
        return true;
      } finally {
        insertPosTracker.stop();
        isUploadingImageRef.current = false;
        setIsUploadingImage(false);
      }
    },
    [intl],
  );

  uploadImageFilesRef.current = uploadImageFiles;
  const editorRef = useRef<Editor | null>(null);

  const editor = useEditor({
    extensions: editorExtensions,
    content: value,
    contentType: "markdown",
    editable: !disabled,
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
      handleClick: (_view, _pos, event) => tryHandleMentionClick(event, openMention),
      handlePaste: (_view, event) => {
        const files = collectImageFilesFromDataTransfer(event.clipboardData);
        if (files.length === 0 || !imagesRef.current) {
          return false;
        }
        event.preventDefault();
        const activeEditor = editorRef.current;
        if (!activeEditor) {
          return true;
        }
        void uploadImageFilesRef.current(activeEditor, files, {
          pos: activeEditor.state.selection.from,
        });
        return true;
      },
      handleDrop: (view, event) => {
        const files = collectImageFilesFromDataTransfer(event.dataTransfer);
        if (files.length === 0 || !imagesRef.current) {
          return false;
        }
        event.preventDefault();
        const activeEditor = editorRef.current;
        if (!activeEditor) {
          return true;
        }
        const dropPos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void uploadImageFilesRef.current(activeEditor, files, {
          pos: dropPos ?? activeEditor.state.selection.from,
        });
        return true;
      },
      handleDOMEvents: {
        blur: (_view) => {
          scheduleBlurCommit(() => _view.hasFocus());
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
    scheduleBlurCommit(() => editorHasFocus(editor));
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

  useEffect(() => {
    if (!editor) {
      return;
    }

    const currentMarkdown = editor.getMarkdown();
    if (currentMarkdown === value) {
      return;
    }

    editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
  }, [editor, value]);

  useEffect(() => {
    if (!editor) {
      return;
    }

    editor.setOptions({
      editorProps: {
        attributes: {
          class: editorContentClassName,
          "aria-label": resolvedAriaLabel,
          ...(disabled ? { "aria-disabled": "true" } : {}),
          ...(id ? { id } : {}),
        },
        handleClick: (_view, _pos, event) => tryHandleMentionClick(event, openMention),
        handlePaste: (_view, event) => {
          const files = collectImageFilesFromDataTransfer(event.clipboardData);
          if (files.length === 0 || !imagesRef.current) {
            return false;
          }
          event.preventDefault();
          const activeEditor = editorRef.current;
          if (!activeEditor) {
            return true;
          }
          void uploadImageFilesRef.current(activeEditor, files, {
            pos: activeEditor.state.selection.from,
          });
          return true;
        },
        handleDrop: (view, event) => {
          const files = collectImageFilesFromDataTransfer(event.dataTransfer);
          if (files.length === 0 || !imagesRef.current) {
            return false;
          }
          event.preventDefault();
          const activeEditor = editorRef.current;
          if (!activeEditor) {
            return true;
          }
          const dropPos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          void uploadImageFilesRef.current(activeEditor, files, {
            pos: dropPos ?? activeEditor.state.selection.from,
          });
          return true;
        },
        handleDOMEvents: {
          blur: (_view) => {
            scheduleBlurCommit(() => editorHasFocus(editor));
            return false;
          },
        },
      },
    });
  }, [
    disabled,
    editor,
    editorContentClassName,
    id,
    openMention,
    resolvedAriaLabel,
    scheduleBlurCommit,
  ]);

  // Editable TipTap leaves Link clicks to the browser when openOnClick is false.
  // Capture mention: navigation so drafts don't open raw mention URLs. The wrapper takes
  // the listener: the editor's own element only exists while it is mounted.
  useEffect(() => {
    const dom = rootRef.current;
    if (!editor || !dom) {
      return;
    }

    const onClick = (event: MouseEvent) => {
      tryHandleMentionClick(event, openMention);
    };
    dom.addEventListener("click", onClick, true);
    return () => {
      dom.removeEventListener("click", onClick, true);
    };
  }, [editor, openMention]);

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

  return (
    <div
      ref={rootRef}
      onBlur={handleRootFocusOut}
      aria-busy={isUploadingImage || undefined}
      className={cn(
        "relative",
        isMinimal
          ? variant === "compact"
            ? "[&_.tiptap]:min-h-6"
            : "[&_.tiptap]:min-h-[3rem]"
          : "rounded-lg border border-border bg-muted [&_.tiptap]:min-h-[8rem]",
        markdownPlaceholderStyles,
        disabled && "opacity-60",
        className,
      )}
    >
      {!disabled && !isMinimal ? (
        <EditorToolbar
          editor={editor}
          disabled={disabled}
          uploadImageFiles={images ? uploadImageFiles : null}
          isUploadingImage={isUploadingImage}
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
      {isUploadingImage ? (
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
            paddingY="0.75u"
            textSize="small"
            textTone="subtlest"
            shadow="resting"
          >
            <Spinner />
            <span>{intl.formatMessage(markdownEditorMessages.imageUploading)}</span>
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

export function MarkdownContent({
  value,
  className,
  contentClassName,
  ariaLabel,
  onOpenMention,
}: {
  value: string;
  className?: string;
  contentClassName?: string;
  ariaLabel?: string;
  onOpenMention?: (mention: ParsedMarkdownMention) => void;
}) {
  const intl = useIntl();
  const resolvedAriaLabel =
    ariaLabel ?? intl.formatMessage(markdownEditorMessages.markdownContentAria);
  const onOpenMentionRef = useRef(onOpenMention);
  onOpenMentionRef.current = onOpenMention;
  const rootRef = useRef<HTMLDivElement>(null);

  const editor = useEditor({
    extensions: markdownBaseExtensions,
    content: value,
    contentType: "markdown",
    editable: false,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: cn(markdownEditorContentClassName, contentClassName),
        "aria-label": resolvedAriaLabel,
      },
      handleClick: (_view, _pos, event) => tryHandleMentionClick(event, onOpenMentionRef.current),
    },
  });

  useEffect(() => {
    if (!editor) {
      return;
    }

    const currentMarkdown = editor.getMarkdown();
    if (currentMarkdown === value) {
      return;
    }

    editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
  }, [editor, value]);

  useEffect(() => {
    if (!editor) {
      return;
    }

    editor.setOptions({
      editorProps: {
        attributes: {
          class: cn(markdownEditorContentClassName, contentClassName),
          "aria-label": resolvedAriaLabel,
        },
        handleClick: (_view, _pos, event) => tryHandleMentionClick(event, onOpenMentionRef.current),
      },
    });
  }, [contentClassName, editor, resolvedAriaLabel]);

  // Non-editable TipTap skips Link click handling, so the browser follows
  // <a href="mention:…"> (often target=_blank). Capture before that happens, on the
  // wrapper: the editor's own element only exists while it is mounted.
  useEffect(() => {
    const dom = rootRef.current;
    if (!editor || !dom) {
      return;
    }

    const onClick = (event: MouseEvent) => {
      tryHandleMentionClick(event, onOpenMentionRef.current);
    };
    dom.addEventListener("click", onClick, true);
    return () => {
      dom.removeEventListener("click", onClick, true);
    };
  }, [editor]);

  if (!editor) {
    return (
      <div
        className={cn(className, contentClassName)}
        aria-busy="true"
        aria-label={resolvedAriaLabel}
      />
    );
  }

  return (
    <div ref={rootRef} className={className}>
      <EditorContent editor={editor} />
    </div>
  );
}

export function MarkdownPreview({
  value,
  className,
  contentClassName,
  emptyMessage,
  variant = "default",
  onOpenMention,
}: {
  value: string;
  className?: string;
  contentClassName?: string;
  emptyMessage?: string;
  variant?: "default" | "minimal";
  onOpenMention?: (mention: ParsedMarkdownMention) => void;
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
    />
  );
}
