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
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { mentionHrefForUser } from "../mention-links";

/** Marks the mentions of the person who reads with `data-mention-reader`, styled in globals.css. */
export function createReaderMentionsExtension(readerId: string | null) {
  return Extension.create({
    name: "readerMentions",
    addProseMirrorPlugins() {
      if (!readerId) return [];
      const href = mentionHrefForUser(readerId);
      return [
        new Plugin({
          props: {
            decorations(state) {
              const found: Decoration[] = [];
              state.doc.descendants((node, position) => {
                if (
                  node.marks.some(({ type, attrs }) => type.name === "link" && attrs.href === href)
                ) {
                  found.push(
                    Decoration.inline(position, position + node.nodeSize, {
                      "data-mention-reader": "",
                    }),
                  );
                }
              });
              return DecorationSet.create(state.doc, found);
            },
          },
        }),
      ];
    },
  });
}
