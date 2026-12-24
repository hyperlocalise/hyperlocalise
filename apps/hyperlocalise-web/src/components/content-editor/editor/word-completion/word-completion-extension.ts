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
import { isComposing } from "@ui-sdk/core";
import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";

import { suggestWords, type Vocabulary, type WordSuggestion } from "./suggest-words";

export type WordCompletionState = {
  suggestions: readonly WordSuggestion[];
  /** The highlighted word. Tab takes it. */
  index: number;
  /** Whether the arrow keys picked the word. Only then does Enter take it, too. */
  picked: boolean;
  /** Where the typed beginning of the word starts and ends. */
  from: number;
  to: number;
};

type Action = { type: "close" } | { type: "refresh" } | { type: "pick"; index: number };

export const CLOSED: WordCompletionState = {
  suggestions: [],
  index: 0,
  picked: false,
  from: 0,
  to: 0,
};

export const wordCompletionKey = new PluginKey<WordCompletionState>("wordCompletion");

/** On the text box while the list is open: `open`, or `picked` once an arrow key moved in it. */
const OPEN_ATTRIBUTE = "data-word-completion";
/** The accepted text reaches the document just after `compositionend`. */
const COMPOSITION_SETTLE_MS = 30;
/** A key press adds one character, or a few when the page was busy. */
const MAX_TYPED_AT_ONCE = 3;

/**
 * Whether the open list of words handles this key. For a wrapper that catches keys before the text
 * box does, such as a table cell that Tab, Enter and Escape leave.
 */
export function wordCompletionTakesKey(event: {
  key: string;
  shiftKey: boolean;
  target: EventTarget | null;
}) {
  const box = (event.target as Element | null)?.closest?.(`[${OPEN_ATTRIBUTE}]`);
  if (!box) return false;
  if (event.key === "Escape") return true;
  if (event.shiftKey) return false;
  return (
    event.key === "Tab" || (event.key === "Enter" && box.getAttribute(OPEN_ATTRIBUTE) === "picked")
  );
}

function wordsAtCursor(state: EditorState, vocabulary: Vocabulary | null): WordCompletionState {
  const { $from, empty } = state.selection;
  if (!empty || !vocabulary || !$from.parent.isTextblock) return CLOSED;
  const before = $from.parent.textBetween(0, $from.parentOffset, "\n", "\n");
  const after = $from.parent.textBetween($from.parentOffset, $from.parent.content.size, "\n", "\n");
  const match = suggestWords(vocabulary, before, after);
  if (!match) return CLOSED;
  return {
    suggestions: match.suggestions,
    index: 0,
    picked: false,
    from: $from.pos - match.typedLength,
    to: $from.pos,
  };
}

/** Typed or deleted by hand, and not pasted, undone, inserted from a match or loaded. */
function isTyping(tr: Transaction) {
  return (
    !tr.getMeta("history$") &&
    !tr.getMeta("paste") &&
    !tr.getMeta("uiEvent") &&
    !tr.getMeta("preventUpdate") &&
    tr.steps.every(
      (step) =>
        step instanceof ReplaceStep &&
        step.slice.size <= MAX_TYPED_AT_ONCE &&
        (step.slice.content.firstChild?.isText ?? true),
    )
  );
}

function dispatch(view: EditorView, action: Action, tr: Transaction = view.state.tr) {
  view.dispatch(tr.setMeta(wordCompletionKey, action));
}

export function isWordCompletionOpen(state: EditorState) {
  return (wordCompletionKey.getState(state)?.suggestions.length ?? 0) > 0;
}

/** Puts a word in place of its typed beginning. Undo brings back what was typed. */
export function acceptWord(view: EditorView, index: number) {
  const current = wordCompletionKey.getState(view.state);
  const word = current?.suggestions[index];
  if (!current || !word || !view.editable) return false;
  dispatch(
    view,
    { type: "close" },
    closeHistory(view.state.tr).insertText(word.text, current.from, current.to).scrollIntoView(),
  );
  return true;
}

export function wordCompletionOptionId(listId: string, index: number) {
  return `${listId}-${index}`;
}

/** Offers words that finish the one being typed. `WordCompletionList` shows them. */
export function createWordCompletionExtension({
  listId,
  getVocabulary,
}: {
  listId: string;
  /** Called on every typed character. Null turns the list off. */
  getVocabulary: () => Vocabulary | null;
}) {
  return Extension.create({
    name: "wordCompletion",
    // Before the keys of the editor itself: Enter, Tab and the arrows belong to an open list.
    priority: 1100,
    addProseMirrorPlugins() {
      // While an input method composes a word, its own list and its own keys come first.
      let composing = false;
      let settle: ReturnType<typeof setTimeout> | undefined;

      const close = (view: EditorView) => {
        if (isWordCompletionOpen(view.state)) dispatch(view, { type: "close" });
        return false;
      };

      return [
        new Plugin<WordCompletionState>({
          key: wordCompletionKey,
          state: {
            init: () => CLOSED,
            apply(tr, value, _previous, next) {
              const action = tr.getMeta(wordCompletionKey) as Action | undefined;
              if (action?.type === "pick") return { ...value, index: action.index, picked: true };
              if (action?.type === "close" || composing) return CLOSED;
              if (action?.type === "refresh") return wordsAtCursor(next, getVocabulary());
              if (tr.docChanged) {
                return isTyping(tr) ? wordsAtCursor(next, getVocabulary()) : CLOSED;
              }
              return tr.selectionSet ? CLOSED : value;
            },
          },
          view: () => ({ destroy: () => clearTimeout(settle) }),
          props: {
            attributes(state) {
              const attributes: Record<string, string> = { "aria-autocomplete": "list" };
              const current = wordCompletionKey.getState(state);
              if (current && current.suggestions.length > 0) {
                attributes[OPEN_ATTRIBUTE] = current.picked ? "picked" : "open";
                attributes["aria-controls"] = listId;
                // Only once picked: before that, a screen reader keeps reading what is typed.
                if (current.picked) {
                  attributes["aria-activedescendant"] = wordCompletionOptionId(
                    listId,
                    current.index,
                  );
                }
              }
              return attributes;
            },
            handleKeyDown(view, event) {
              const current = wordCompletionKey.getState(view.state) ?? CLOSED;
              const total = current.suggestions.length;
              if (total === 0 || isComposing(event)) return false;
              if (event.metaKey || event.ctrlKey || event.altKey) return false;
              if (event.key === "Escape") {
                // Only the list closes, not the row or panel around the text box.
                event.stopPropagation();
                dispatch(view, { type: "close" });
                return true;
              }
              if (event.shiftKey) return false;
              if (event.key === "Tab" || (event.key === "Enter" && current.picked)) {
                return acceptWord(view, current.index);
              }
              const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
              if (!step) return false;
              dispatch(view, { type: "pick", index: (current.index + step + total) % total });
              return true;
            },
            handleDOMEvents: {
              compositionstart(view) {
                clearTimeout(settle);
                composing = true;
                return close(view);
              },
              compositionend(view) {
                clearTimeout(settle);
                settle = setTimeout(() => {
                  composing = false;
                  if (!view.isDestroyed && view.hasFocus()) dispatch(view, { type: "refresh" });
                }, COMPOSITION_SETTLE_MS);
                return false;
              },
              blur: close,
            },
          },
        }),
      ];
    },
  });
}
