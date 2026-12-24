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
import { closeHistory } from "@tiptap/pm/history";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

import { suggest, suggestNext, type Suggestion, type Vocabulary } from "./suggest";

export type VariantId = "inline" | "list" | "strip";
export type CompletionState = {
  suggestions: Suggestion[];
  /** The list's highlighted row, or the strip's inserted word. -1 is none. */
  index: number;
  from: number;
  to: number;
  /** Strip: what was typed, while Tab goes through the words. */
  typed: string | null;
};
type Action = { type: "close" } | { type: "refresh" } | { type: "set"; state: CompletionState };

export const EMPTY: CompletionState = { suggestions: [], index: -1, from: 0, to: 0, typed: null };
export const completionKey = new PluginKey<CompletionState>("wordCompletion");

function compute(state: EditorState, variant: VariantId, vocabulary: Vocabulary | null) {
  const { $from, empty } = state.selection;
  if (!empty || !vocabulary || !$from.parent.isTextblock) return EMPTY;
  const before = $from.parent.textBetween(0, $from.parentOffset, "\n", "\n");
  const after = $from.parent.textBetween($from.parentOffset, $from.parent.content.size, "\n", "\n");
  const match =
    suggest(vocabulary, before, after, {
      minTyped: variant === "strip" ? 1 : 2,
      ignoreAccents: variant !== "inline",
    }) ?? (variant === "strip" ? suggestNext(vocabulary, before, after) : null);
  if (!match) return EMPTY;
  return {
    suggestions: match.suggestions,
    index: variant === "list" ? 0 : -1,
    from: $from.pos - match.typedLength,
    to: $from.pos,
    typed: null,
  };
}

function dispatch(view: EditorView, action: Action, tr: Transaction = view.state.tr) {
  view.dispatch(tr.setMeta(completionKey, action));
}

export function accept(view: EditorView, index: number) {
  const current = completionKey.getState(view.state);
  const word = current?.suggestions[index];
  if (!word || !current) return false;
  const tr = closeHistory(view.state.tr).insertText(word.text, current.from, current.to);
  dispatch(view, { type: "close" }, tr);
  return true;
}

/** Strip: puts the next word in place of the last one, and ends with what was typed. */
export function cycle(view: EditorView, step: 1 | -1, target?: number) {
  const current = completionKey.getState(view.state);
  if (!current || current.suggestions.length === 0) return false;
  const typed = current.typed ?? view.state.doc.textBetween(current.from, current.to);
  const stops = current.suggestions.length + 1;
  const index = target ?? ((current.index + 1 + step + stops) % stops) - 1;
  const text = current.suggestions[index]?.text ?? typed;
  const base = current.typed === null ? closeHistory(view.state.tr) : view.state.tr;
  const tr = text
    ? base.insertText(text, current.from, current.to)
    : base.delete(current.from, current.to);
  dispatch(
    view,
    { type: "set", state: { ...current, typed, index, to: current.from + text.length } },
    tr,
  );
  return true;
}

export function createCompletionPlugin({
  variant,
  getVocabulary,
  onChange,
}: {
  variant: VariantId;
  getVocabulary: () => Vocabulary | null;
  onChange: (view: EditorView, state: CompletionState) => void;
}) {
  // While an input method composes a word, its own candidate list and keys come first.
  let composing = false;

  return new Plugin<CompletionState>({
    key: completionKey,
    state: {
      init: () => EMPTY,
      apply(tr, value, _old, next) {
        const action = tr.getMeta(completionKey) as Action | undefined;
        if (action?.type === "set") return action.state;
        if (action?.type === "close" || composing) return EMPTY;
        if (action?.type === "refresh") return compute(next, variant, getVocabulary());
        if (tr.docChanged) {
          const typedByHand =
            !tr.getMeta("history$") && !tr.getMeta("paste") && !tr.getMeta("preventUpdate");
          return typedByHand ? compute(next, variant, getVocabulary()) : EMPTY;
        }
        return tr.selectionSet ? EMPTY : value;
      },
    },
    view: (view) => {
      onChange(view, EMPTY);
      return {
        update(current, previous) {
          const state = completionKey.getState(current.state) ?? EMPTY;
          if (state !== completionKey.getState(previous)) onChange(current, state);
        },
      };
    },
    props: {
      decorations(state) {
        const current = completionKey.getState(state);
        if (variant !== "inline" || !current?.suggestions.length) return null;
        const rest = current.suggestions[0].text.slice(current.to - current.from);
        return DecorationSet.create(state.doc, [
          Decoration.widget(
            current.to,
            () => {
              const ghost = document.createElement("span");
              ghost.textContent = rest;
              ghost.className = "pointer-events-none text-subtle-foreground";
              ghost.dataset.wordCompletion = "ghost";
              ghost.ariaHidden = "true";
              return ghost;
            },
            { side: 1, key: rest, ignoreSelection: true },
          ),
        ]);
      },
      handleKeyDown(view, event) {
        if (event.isComposing || event.keyCode === 229) return false;
        const current = completionKey.getState(view.state) ?? EMPTY;
        const total = current.suggestions.length;
        if (total === 0 || event.metaKey || event.ctrlKey || event.altKey) return false;
        if (event.key === "Escape") {
          event.stopPropagation();
          dispatch(view, { type: "close" });
          return true;
        }
        if (variant === "strip") {
          return event.key === "Tab" ? cycle(view, event.shiftKey ? -1 : 1) : false;
        }
        if (event.key === "Tab" && !event.shiftKey) return accept(view, Math.max(current.index, 0));
        if (variant !== "list" || event.shiftKey) return false;
        if (event.key === "Enter") return accept(view, current.index);
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (!step) return false;
        dispatch(view, {
          type: "set",
          state: { ...current, index: (current.index + step + total) % total },
        });
        return true;
      },
      handleDOMEvents: {
        compositionstart(view) {
          composing = true;
          if (completionKey.getState(view.state)?.suggestions.length)
            dispatch(view, { type: "close" });
          return false;
        },
        compositionend(view) {
          // The accepted text reaches the document just after this event.
          setTimeout(() => {
            composing = false;
            if (!view.isDestroyed) dispatch(view, { type: "refresh" });
          }, 30);
          return false;
        },
        blur(view) {
          if (completionKey.getState(view.state)?.suggestions.length)
            dispatch(view, { type: "close" });
          return false;
        },
        focus(view) {
          // The demo starts in the middle of a word, so offer it once the click has placed the cursor.
          setTimeout(() => {
            if (!view.isDestroyed && !composing) dispatch(view, { type: "refresh" });
          }, 60);
          return false;
        },
      },
    },
  });
}
