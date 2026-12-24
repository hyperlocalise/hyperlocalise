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
import { Box } from "@/components/ui/layout/box";
import { CaretDownIcon, CaretUpIcon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useState } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { preferredScrollBehavior } from "@/lib/primitives/scroll-behavior";

import {
  acceptDocumentSuggestions,
  getDocumentSuggestions,
  rejectDocumentSuggestions,
} from "./document-suggestions";
import { documentEditorMessages as messages } from "./document-editor.messages";
import type { DocumentTranslationProgress } from "./use-document-translation";

function scrollToSuggestion(editor: Editor, id: string) {
  const card = editor.view.dom.querySelector(`[data-suggestion-id="${CSS.escape(id)}"]`);
  card?.scrollIntoView({ behavior: preferredScrollBehavior(), block: "center" });
}

/** Floats over a `DocumentEditor` while AI translates it, or while suggestions wait for review. */
export function DocumentSuggestionBar({
  editor,
  progress,
  onStop,
}: {
  editor: Editor;
  progress: DocumentTranslationProgress | null;
  onStop: () => void;
}) {
  const intl = useIntl();
  const suggestions = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      getDocumentSuggestions(current.state).map((suggestion) => ({
        id: suggestion.id,
        pending: suggestion.status === "pending",
      })),
    equalityFn: (a, b) =>
      a === b ||
      (!!a &&
        !!b &&
        a.length === b.length &&
        a.every((entry, index) => entry.id === b[index].id && entry.pending === b[index].pending)),
  });
  const [cursor, setCursor] = useState(0);
  if (suggestions.length === 0 && !progress) return null;

  const step = (delta: number) => {
    if (suggestions.length === 0) return;
    const next = (cursor + delta + suggestions.length) % suggestions.length;
    setCursor(next);
    scrollToSuggestion(editor, suggestions[next].id);
  };

  return (
    <div className="pointer-events-none sticky bottom-4 z-20 flex justify-center">
      <div
        role="status"
        className="pointer-events-auto flex items-center gap-1 rounded-full border border-border bg-popover/95 py-1 ps-3 pe-1 text-sm shadow-floating backdrop-blur"
      >
        {progress ? (
          <>
            <Spinner size="sm" />
            <Box tagName="span" paddingStart="0.75u" textNumeric="tabular">
              {intl.formatMessage(messages.translateProgress, progress)}
            </Box>
            <Button size="xs" variant="ghost" shape="pill" onClick={onStop}>
              {intl.formatMessage(messages.translateStop)}
            </Button>
            {suggestions.length > 0 ? (
              <Separator orientation="vertical" length="short" aria-hidden />
            ) : null}
          </>
        ) : null}
        {suggestions.length > 0 ? (
          <>
            <UnicornIcon className="size-3.5 text-category-2" weight="fill" />
            <Box tagName="span" paddingX="0.5u" textNumeric="tabular">
              {intl.formatMessage(messages.suggestionCount, { count: suggestions.length })}
            </Box>
            <Button
              size="icon-xs"
              variant="ghost"
              shape="pill"
              aria-label={intl.formatMessage(messages.previousSuggestion)}
              onClick={() => step(-1)}
            >
              <CaretUpIcon />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              shape="pill"
              aria-label={intl.formatMessage(messages.nextSuggestion)}
              onClick={() => step(1)}
            >
              <CaretDownIcon />
            </Button>
            <Button
              size="xs"
              variant="ghost"
              shape="pill"
              onClick={() =>
                rejectDocumentSuggestions(
                  editor,
                  suggestions.map((suggestion) => suggestion.id),
                )
              }
            >
              {intl.formatMessage(messages.rejectAll)}
            </Button>
            <Button
              size="xs"
              shape="pill"
              disabled={!suggestions.some((suggestion) => suggestion.pending)}
              onClick={() =>
                acceptDocumentSuggestions(
                  editor,
                  suggestions.map((suggestion) => suggestion.id),
                )
              }
            >
              {intl.formatMessage(messages.acceptAll)}
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}
