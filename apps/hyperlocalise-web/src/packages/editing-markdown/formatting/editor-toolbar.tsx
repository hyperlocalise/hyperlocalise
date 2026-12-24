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
import type { ReactNode } from "react";
import {
  TextBIcon,
  TextHThreeIcon,
  TextHTwoIcon,
  TextItalicIcon,
  ListBulletsIcon,
  ListNumbersIcon,
  QuotesIcon,
  CodeIcon,
  ImageIcon,
} from "@phosphor-icons/react";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import type { MarkdownEditorUploadImageFiles } from "../adding-images/image-upload";
import {
  getMarkdownEditorImageSourceLabels,
  insertMarkdownEditorImageViaSourceDialog,
} from "../adding-images/image-source-dialog";
import { formattingMessages } from "./formatting.messages";

type MarkdownCommandChain = ReturnType<Editor["chain"]> & {
  toggleBold: () => MarkdownCommandChain;
  toggleItalic: () => MarkdownCommandChain;
  toggleHeading: (attributes: { level: 2 | 3 }) => MarkdownCommandChain;
  toggleBlockquote: () => MarkdownCommandChain;
  toggleCode: () => MarkdownCommandChain;
};

function markdownCommandChain(editor: Editor): MarkdownCommandChain {
  return editor.chain().focus() as unknown as MarkdownCommandChain;
}

function MarkdownToolbarButton({
  icon,
  title,
  pressed = false,
  disabled = false,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="quiet"
            size="compact"
            aria-label={title}
            aria-pressed={pressed}
            disabled={disabled}
            onMouseDown={(event) => {
              // Keep the editor selection while clicking the toolbar control.
              event.preventDefault();
            }}
            onClick={onClick}
            className="min-w-7 px-2"
          />
        }
      >
        {icon}
      </TooltipTrigger>
      <TooltipContent>{title}</TooltipContent>
    </Tooltip>
  );
}

async function insertImageViaToolbar(
  editor: Editor,
  intl: ReturnType<typeof useIntl>,
  uploadImageFiles: MarkdownEditorUploadImageFiles | null,
) {
  const allowUpload = Boolean(uploadImageFiles);
  await insertMarkdownEditorImageViaSourceDialog(editor, getMarkdownEditorImageSourceLabels(intl), {
    allowUpload,
    uploadImageFiles,
    pos: editor.state.selection.from,
  });
}

export function EditorToolbar({
  editor,
  disabled,
  uploadImageFiles = null,
  isUploadingImage = false,
}: {
  editor: Editor;
  disabled: boolean;
  uploadImageFiles?: MarkdownEditorUploadImageFiles | null;
  isUploadingImage?: boolean;
}) {
  const intl = useIntl();
  const isDisabled = disabled || !editor.isEditable;
  const activeMarks = useEditorState({
    editor,
    selector: ({ editor: activeEditor }) => ({
      bold: activeEditor.isActive("bold"),
      italic: activeEditor.isActive("italic"),
      heading2: activeEditor.isActive("heading", { level: 2 }),
      heading3: activeEditor.isActive("heading", { level: 3 }),
      bulletList: activeEditor.isActive("bulletList"),
      orderedList: activeEditor.isActive("orderedList"),
      blockquote: activeEditor.isActive("blockquote"),
      code: activeEditor.isActive("code"),
    }),
  });

  return (
    <div
      data-markdown-toolbar=""
      className="flex flex-wrap items-center gap-1 border-b border-border bg-muted px-2 py-1.5"
    >
      <MarkdownToolbarButton
        icon={<TextBIcon className="size-4" aria-hidden />}
        title={intl.formatMessage(formattingMessages.boldTitle)}
        pressed={activeMarks.bold}
        disabled={isDisabled}
        onClick={() => markdownCommandChain(editor).toggleBold().run()}
      />
      <MarkdownToolbarButton
        icon={<TextItalicIcon className="size-4" aria-hidden />}
        title={intl.formatMessage(formattingMessages.italicTitle)}
        pressed={activeMarks.italic}
        disabled={isDisabled}
        onClick={() => markdownCommandChain(editor).toggleItalic().run()}
      />
      <MarkdownToolbarButton
        icon={<TextHTwoIcon className="size-4" aria-hidden />}
        title={intl.formatMessage(formattingMessages.heading2Title)}
        pressed={activeMarks.heading2}
        disabled={isDisabled}
        onClick={() => markdownCommandChain(editor).toggleHeading({ level: 2 }).run()}
      />
      <MarkdownToolbarButton
        icon={<TextHThreeIcon className="size-4" aria-hidden />}
        title={intl.formatMessage(formattingMessages.heading3Title)}
        pressed={activeMarks.heading3}
        disabled={isDisabled}
        onClick={() => markdownCommandChain(editor).toggleHeading({ level: 3 }).run()}
      />
      <MarkdownToolbarButton
        icon={<ListBulletsIcon className="size-4" aria-hidden />}
        title={intl.formatMessage(formattingMessages.bulletListTitle)}
        pressed={activeMarks.bulletList}
        disabled={isDisabled}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      />
      <MarkdownToolbarButton
        icon={<ListNumbersIcon className="size-4" aria-hidden />}
        title={intl.formatMessage(formattingMessages.orderedListTitle)}
        pressed={activeMarks.orderedList}
        disabled={isDisabled}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      />
      <MarkdownToolbarButton
        icon={<QuotesIcon className="size-4" aria-hidden />}
        title={intl.formatMessage(formattingMessages.blockquoteTitle)}
        pressed={activeMarks.blockquote}
        disabled={isDisabled}
        onClick={() => markdownCommandChain(editor).toggleBlockquote().run()}
      />
      <MarkdownToolbarButton
        icon={<CodeIcon className="size-4" aria-hidden />}
        title={intl.formatMessage(formattingMessages.codeTitle)}
        pressed={activeMarks.code}
        disabled={isDisabled}
        onClick={() => markdownCommandChain(editor).toggleCode().run()}
      />
      <MarkdownToolbarButton
        icon={<ImageIcon className="size-4" aria-hidden />}
        title={intl.formatMessage(formattingMessages.imageTitle)}
        disabled={isDisabled || isUploadingImage}
        onClick={() => {
          void insertImageViaToolbar(editor, intl, uploadImageFiles);
        }}
      />
    </div>
  );
}
