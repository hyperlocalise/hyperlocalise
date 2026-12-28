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
import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

import { closeWordCompletion } from "@/packages/content-editor/writing-translations/completing-words/word-completion-extension";
import {
  nextLetterCase,
  offsetAfterEdits,
  type LetterCaseOptions,
  type LetterCaseRun,
} from "./letter-case";
import { isLetterCaseKey } from "./letter-case-key";

type TextRange = { offsetStart: number; offsetEnd: number; posStart: number };

/** The text before a position, with a line break between paragraphs. */
function offsetAt(doc: ProseMirrorNode, pos: number) {
  return doc.textBetween(0, pos, "\n", "\n").length;
}

/** Switches the letter case of the selected text, or of the word at the cursor. */
export function createLetterCaseExtension({
  getOptions,
  getTextRanges,
}: {
  getOptions: () => LetterCaseOptions;
  /** Where each piece of text of the document is. */
  getTextRanges: (doc: ProseMirrorNode) => TextRange[];
}) {
  return Extension.create({
    name: "contentEditorLetterCase",
    addProseMirrorPlugins() {
      // The next press goes on from the last one when nothing changed in between.
      let last: { doc: ProseMirrorNode; from: number; to: number; run: LetterCaseRun } | null =
        null;

      const switchCase = (view: EditorView) => {
        const { doc, selection } = view.state;
        const { from, to, anchor, head } = selection;
        const ranges = getTextRanges(doc);
        const goesOn = last && last.doc === doc && last.from === from && last.to === to;
        const next = nextLetterCase(
          offsetText(doc),
          offsetAt(doc, from),
          offsetAt(doc, to),
          { ...getOptions(), breaks: ranges.map((range) => range.offsetStart) },
          goesOn ? last!.run : null,
        );
        if (!next) return;

        const tr = closeHistory(view.state.tr);
        for (const edit of next.edits.toReversed()) {
          const range = ranges.find(
            ({ offsetStart, offsetEnd }) => offsetStart <= edit.start && edit.end <= offsetEnd,
          );
          if (!range) continue;
          const start = range.posStart + edit.start - range.offsetStart;
          const marks = doc.nodeAt(start)?.marks;
          tr.replaceWith(
            start,
            range.posStart + edit.end - range.offsetStart,
            view.state.schema.text(edit.text, marks),
          );
        }
        if (selection instanceof TextSelection) {
          const after = (pos: number) => {
            const offset = offsetAt(doc, pos);
            return pos + offsetAfterEdits(next.edits, offset) - offset;
          };
          tr.setSelection(TextSelection.create(tr.doc, after(anchor), after(head)));
        }
        view.dispatch(closeWordCompletion(tr).scrollIntoView());
        const { state } = view;
        last = {
          doc: state.doc,
          from: state.selection.from,
          to: state.selection.to,
          run: next.run,
        };
      };

      return [
        new Plugin({
          key: new PluginKey("contentEditorLetterCase"),
          props: {
            handleKeyDown(view, event) {
              if (!isLetterCaseKey(event)) return false;
              if (view.editable) switchCase(view);
              // Also without a letter to change: in a browser, Shift+F3 would open its search.
              return true;
            },
          },
        }),
      ];
    },
  });
}

function offsetText(doc: ProseMirrorNode) {
  return doc.textBetween(0, doc.content.size, "\n", "\n");
}
