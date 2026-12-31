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
import { Extension, type Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

import type { Piece } from "@/lib/translation/adapt-memory-translation";
import { closeWordCompletion } from "@/packages/content-editor/writing-translations/completing-words/word-completion-extension";
import {
  missingTags,
  nextInsertion,
  tagRanges,
  type InsertedPieces,
  type SourcePieceOptions,
} from "./source-pieces";
import { tagCommandOf, type TagCommand } from "./tag-command-key";

type TextRange = { offsetStart: number; offsetEnd: number; posStart: number };

export type TagContext = {
  sourceText: string;
  /** What the source has to insert in this field. */
  source: readonly Piece[];
  /** The translation as it is saved, which can hold more than the field shows. */
  targetText: string;
  options: SourcePieceOptions;
  /** Where each piece of text of the document is. */
  getTextRanges: (doc: ProseMirrorNode) => TextRange[];
};

/** One step for Undo, whose text the word list doesn't try to finish. */
function dispatch(view: EditorView, change: (tr: Transaction) => void) {
  const tr = closeHistory(view.state.tr);
  change(tr);
  view.dispatch(closeWordCompletion(tr).scrollIntoView());
}

function insertAround(view: EditorView, before: string, after: string) {
  dispatch(view, (tr) => {
    const { selection } = tr;
    // Selecting everything selects from outside the first line.
    const { from, to } = TextSelection.between(selection.$from, selection.$to);
    if (after) {
      tr.insertText(after, to);
      tr.insertText(before, from);
    } else {
      tr.insertText(before, from, to);
    }
    const end = after ? to + before.length + after.length : from + before.length;
    tr.setSelection(TextSelection.create(tr.doc, end));
  });
}

function insertAll(view: EditorView, { source, targetText, options }: TagContext) {
  const text = missingTags(source, targetText, options)
    .map((piece) => piece.text)
    .join("");
  if (!text) return;
  dispatch(view, (tr) => {
    const { to } = TextSelection.between(tr.selection.$from, tr.selection.$to);
    tr.insertText(text, to);
    tr.setSelection(TextSelection.create(tr.doc, to + text.length));
  });
}

function removeAll(view: EditorView, { options, getTextRanges }: TagContext) {
  const { doc } = view.state;
  const textRanges = getTextRanges(doc);
  const ranges = tagRanges(doc.textBetween(0, doc.content.size, "\n", "\n"), options);
  if (ranges.length === 0) return;
  dispatch(view, (tr) => {
    for (const { start, end } of ranges.toReversed()) {
      for (const range of textRanges.toReversed()) {
        const from = Math.max(start, range.offsetStart);
        const to = Math.min(end, range.offsetEnd);
        if (from >= to) continue;
        const posOf = (offset: number) => range.posStart + offset - range.offsetStart;
        tr.delete(posOf(from), posOf(to));
      }
    }
  });
}

/** Runs a command of the buttons under the field. */
export function runTagCommand(
  view: EditorView,
  command: Exclude<TagCommand, "insertNextTag">,
  context: TagContext,
) {
  if (command === "insertAllTags") insertAll(view, context);
  else removeAll(view, context);
}

/** Inserts tags, placeholders and numbers of the source, and removes tags, with the keyboard. */
export function createInsertTagsExtension(getContext: (editor: Editor) => TagContext) {
  return Extension.create({
    name: "contentEditorInsertTags",
    addProseMirrorPlugins() {
      const { editor } = this;
      let previous: InsertedPieces | null = null;
      return [
        new Plugin({
          key: new PluginKey("contentEditorInsertTags"),
          props: {
            handleKeyDown(view, event) {
              const command = tagCommandOf(event);
              if (!command) return false;
              // Also with nothing to insert: on a Mac, the key would type a character.
              if (!view.editable) return true;
              const context = getContext(editor);
              if (command !== "insertNextTag") {
                runTagCommand(view, command, context);
                return true;
              }
              const next = nextInsertion({
                ...context,
                hasSelection: !view.state.selection.empty,
                previous,
              });
              if (next) {
                previous = next.inserted;
                insertAround(view, next.insertion.before, next.insertion.after);
              }
              return true;
            },
          },
        }),
      ];
    },
  });
}
