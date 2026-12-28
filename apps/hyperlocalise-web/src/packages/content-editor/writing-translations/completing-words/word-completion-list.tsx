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
import { GlossariesIcon, ProjectsIcon, TranslationMemoriesIcon } from "@/components/ui/app-icons";
import { autoUpdate, computePosition, flip, offset, shift, size } from "@floating-ui/dom";
import { BracketsCurlyIcon, type Icon } from "@phosphor-icons/react";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Kbd } from "@/components/ui/kbd";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { useTopLayerContainer } from "@/components/ui/popout-document";
import { MatchScore } from "@/components/ui/match-score";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { cn } from "@/lib/primitives/cn";

import type { WordOrigin, WordSuggestion } from "./suggest-words";
import {
  acceptWord,
  CLOSED,
  wordCompletionKey,
  wordCompletionOptionId,
  type WordCompletionState,
} from "./word-completion-extension";
import { wordCompletionMessages as messages } from "./word-completion.messages";

const ORIGINS: Record<WordOrigin, { Icon: Icon; label: MessageDescriptor }> = {
  glossary: { Icon: GlossariesIcon, label: messages.originGlossary },
  ai: { Icon: UnicornIcon, label: messages.originAi },
  memory: { Icon: TranslationMemoriesIcon, label: messages.originMemory },
  placeholder: { Icon: BracketsCurlyIcon, label: messages.originPlaceholder },
  project: { Icon: ProjectsIcon, label: messages.originProject },
};

/** The list's own padding and its row's, so its words line up with the word being typed. */
const WORD_INSET = 12;
const GAP = 6;
const SCREEN_MARGIN = 8;

const directionOf = (editor: Editor) =>
  getComputedStyle(editor.view.dom).direction === "rtl" ? "rtl" : "ltr";

function OriginLabel({ suggestion }: { suggestion: WordSuggestion }) {
  const { Icon, label } = ORIGINS[suggestion.origin];
  return (
    <>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1}>
        <FormattedMessage {...label} values={{ term: suggestion.sourceTerm }} />
      </Text>
      {suggestion.matchPercent === undefined ? null : (
        <MatchScore percent={suggestion.matchPercent} size="xs" />
      )}
    </>
  );
}

function OpenList({
  editor,
  listId,
  state,
}: {
  editor: Editor;
  listId: string;
  state: WordCompletionState;
}) {
  const intl = useIntl();
  const listRef = useRef<HTMLDivElement>(null);
  const typedLength = state.to - state.from;
  // Above or below the word. The list keeps its side when fewer words are left, so it never jumps
  // over the text while people type.
  const side = useRef<{ word: number; side: "top" | "bottom" }>(undefined);
  const container = useTopLayerContainer();

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const { view } = editor;
    const rtl = directionOf(editor) === "rtl";
    const word = {
      contextElement: view.dom,
      getBoundingClientRect() {
        const start = view.coordsAtPos(state.from, 1);
        const end = view.coordsAtPos(state.to, -1);
        // A word that wraps starts one line up: the list goes below the line of the cursor.
        const x = rtl ? start.right : start.left;
        const y = Math.min(start.top, end.top);
        return new DOMRect(x, y, 0, end.bottom - y);
      },
    };
    return autoUpdate(word, list, () => {
      if (view.isDestroyed) return;
      void computePosition(word, list, {
        strategy: "fixed",
        placement: `${side.current?.word === state.from ? side.current.side : "bottom"}-${rtl ? "end" : "start"}`,
        middleware: [
          offset({ mainAxis: GAP, alignmentAxis: -WORD_INSET }),
          flip({ padding: SCREEN_MARGIN }),
          shift({ padding: SCREEN_MARGIN }),
          size({
            padding: SCREEN_MARGIN,
            apply: ({ availableHeight }) => {
              list.style.maxHeight = `${Math.max(availableHeight, 0)}px`;
            },
          }),
        ],
      }).then(({ x, y, placement }) => {
        side.current = { word: state.from, side: placement.startsWith("top") ? "top" : "bottom" };
        list.style.left = `${x}px`;
        list.style.top = `${y}px`;
        list.style.visibility = "visible";
      });
    });
  }, [container, editor, state]);

  useLayoutEffect(() => {
    // Only matters where the list is taller than its room, such as with very large text.
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [state.index]);

  if (!container) return null;
  return createPortal(
    <div
      ref={listRef}
      id={listId}
      role="listbox"
      dir={directionOf(editor)}
      aria-label={intl.formatMessage(messages.listLabel)}
      // No motion: it opens and closes with the typing itself, hundreds of times a day. Unseen until
      // it has its place.
      // oxlint-disable-next-line hyperlocalise/start-end-classes -- It moves to a measured place on the screen.
      className="invisible fixed top-0 left-0 z-popover flex w-max max-w-[min(28rem,calc(100vw-1rem))] min-w-56 flex-col rounded-xl bg-popover/95 text-popover-foreground shadow-floating ring-1 ring-border backdrop-blur-xl"
      // The text box keeps the focus.
      onMouseDown={(event) => event.preventDefault()}
    >
      <ScrollArea frame="inherit" overscroll="contain" tabStop={false}>
        <Box padding="0.5u">
          {state.suggestions.map((suggestion, index) => {
            const highlighted = index === state.index;
            return (
              <button
                key={suggestion.text}
                id={wordCompletionOptionId(listId, index)}
                type="button"
                role="option"
                // The text box keeps the focus and names the option with aria-activedescendant.
                tabIndex={-1}
                aria-selected={highlighted}
                className={cn(
                  // The origin never takes the room of the word: a long source term is cut off instead.
                  "grid w-full grid-cols-[minmax(0,1fr)_fit-content(45%)] items-center gap-4 rounded-lg px-2 py-1.5 text-start max-sm:[&_kbd]:hidden [&_kbd]:shrink-0",
                  // Every row keeps the room for the key, so nothing moves with the highlight.
                  highlighted ? "bg-accent" : "hover:bg-accent-muted [&_kbd]:invisible",
                )}
                onClick={() => acceptWord(editor.view, index)}
              >
                <bdi className="min-w-0 text-sm wrap-anywhere">
                  <Text tagName="span" size="inherit" weight="bold">
                    {suggestion.text.slice(0, typedLength)}
                  </Text>
                  {suggestion.text.slice(typedLength)}
                </bdi>
                <Row tagName="span" spacing="0.5u" alignY="center" width="auto" minWidth="0">
                  <OriginLabel suggestion={suggestion} />
                  <Kbd aria-hidden>
                    <FormattedMessage {...messages.takeKey} />
                  </Kbd>
                </Row>
              </button>
            );
          })}
        </Box>
      </ScrollArea>
    </div>,
    container,
  );
}

/** The words that can finish the one being typed, under the cursor of a translation text box. */
export function WordCompletionList({ editor, listId }: { editor: Editor; listId: string }) {
  const state =
    useEditorState({
      editor,
      selector: ({ editor: current }) => wordCompletionKey.getState(current.state) ?? CLOSED,
      equalityFn: Object.is,
    }) ?? CLOSED;
  const [first] = state.suggestions;

  return (
    <>
      {/* Always there: a screen reader reads out what changes in it, not what comes with it. */}
      <VisuallyHidden role="status">
        {first && !state.picked ? (
          <FormattedMessage {...messages.announcement} values={{ word: first.text }} />
        ) : null}
      </VisuallyHidden>
      {first ? <OpenList editor={editor} listId={listId} state={state} /> : null}
    </>
  );
}
