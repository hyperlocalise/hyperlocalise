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
import { Separator } from "@/components/ui/separator";
import { createElement, useState } from "react";
import { RewritePopover } from "@/packages/rewriting-with-ai/rewrite-popover";
import type { MarkdownSelectionAiConfig } from "@/packages/rewriting-with-ai/rewriting-with-ai.types";
import type { Editor } from "@tiptap/core";
import { BubbleMenu } from "@tiptap/react/menus";
import {
  LinkIcon,
  TextBIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
  CodeIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";

import { getMarkdownEditorLinkLabels, promptMarkdownEditorLink } from "../link-dialog";
import { formattingMessages } from "./formatting.messages";

function BubbleMenuButton({
  active,
  label,
  icon,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: Icon;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      size="xs"
      variant="ghost"
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "size-7 rounded-md p-0 text-muted-foreground hover:text-foreground",
        active && "bg-muted text-foreground",
      )}
      onMouseDown={(event) => {
        // Keep the editor selection while clicking the bubble control.
        event.preventDefault();
      }}
      onClick={onClick}
    >
      {createElement(icon, { className: "size-3.5" })}
    </Button>
  );
}

export function SelectionToolbar({
  editor,
  onLinkPromptOpenChange,
  selectionAi,
}: {
  editor: Editor;
  selectionAi?: MarkdownSelectionAiConfig;
  onLinkPromptOpenChange?: (open: boolean) => void;
}) {
  const intl = useIntl();
  const [askOpen, setAskOpen] = useState(false);

  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: "top", offset: 8 }}
      shouldShow={({ editor: activeEditor, state }) => {
        const { empty } = state.selection;
        return (
          activeEditor.isEditable && (askOpen || (!empty && !activeEditor.isActive("codeBlock")))
        );
      }}
    >
      <div
        data-markdown-bubble-menu=""
        className="flex items-center gap-0.5 rounded-lg border border-border bg-popover p-1 shadow-floating"
      >
        {selectionAi ? (
          <RewritePopover
            editor={editor}
            config={selectionAi}
            open={askOpen}
            onOpenChange={setAskOpen}
          />
        ) : null}
        <BubbleMenuButton
          active={editor.isActive("bold")}
          label={intl.formatMessage(formattingMessages.bubbleBold)}
          icon={TextBIcon}
          onClick={() => editor.chain().focus().toggleBold().run()}
        />
        <BubbleMenuButton
          active={editor.isActive("italic")}
          label={intl.formatMessage(formattingMessages.bubbleItalic)}
          icon={TextItalicIcon}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        />
        <BubbleMenuButton
          active={editor.isActive("strike")}
          label={intl.formatMessage(formattingMessages.bubbleStrike)}
          icon={TextStrikethroughIcon}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        />
        <BubbleMenuButton
          active={editor.isActive("code")}
          label={intl.formatMessage(formattingMessages.bubbleCode)}
          icon={CodeIcon}
          onClick={() => editor.chain().focus().toggleCode().run()}
        />
        <Separator orientation="vertical" length="short" aria-hidden />
        <BubbleMenuButton
          active={editor.isActive("link")}
          label={intl.formatMessage(formattingMessages.bubbleLink)}
          icon={LinkIcon}
          onClick={() => {
            if (editor.isActive("link")) {
              editor.chain().focus().unsetLink().run();
              return;
            }

            const previousUrl = editor.getAttributes("link").href;
            onLinkPromptOpenChange?.(true);
            void promptMarkdownEditorLink(
              getMarkdownEditorLinkLabels(intl),
              typeof previousUrl === "string" ? previousUrl : undefined,
            ).then((url) => {
              if (editor.isDestroyed) return;
              if (url) {
                editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
              } else {
                editor.commands.focus();
              }
              queueMicrotask(() => onLinkPromptOpenChange?.(false));
            });
          }}
        />
      </div>
    </BubbleMenu>
  );
}
