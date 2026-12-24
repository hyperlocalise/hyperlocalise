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

/** Stands in for `@canva/design`, which only runs inside Canva: a design made of text boxes. */

/** A text box. Canva shows one text as several runs when parts of it look different. */
class TextBox {
  readonly type = "text";
  constructor(
    private plaintext: string,
    readonly locked = false,
  ) {}

  readonly text = {
    readPlaintext: () => this.plaintext,
    readTextRegions: () => [{ text: this.plaintext }],
    replaceText: ({ index, length }: { index: number; length: number }, text: string) => {
      this.plaintext =
        this.plaintext.slice(0, index) + text + this.plaintext.slice(index + length);
    },
  };
}

export type CanvaPage = {
  /** The page's texts, from top to bottom. */
  texts: () => string[];
  /** Types over a text. */
  retype: (from: string, to: string) => void;
  elements: { toArray: () => TextBox[] };
};

/** A page with a box for each text. */
export function canvaPage(texts: readonly string[]): CanvaPage {
  const boxes = texts.map((text) => new TextBox(text));
  return {
    texts: () => boxes.map((box) => box.text.readPlaintext()),
    retype(from, to) {
      const box = boxes.find((candidate) => candidate.text.readPlaintext() === from);
      if (!box) {
        throw new Error(`No text box says ${JSON.stringify(from)}`);
      }
      box.text.replaceText({ index: 0, length: from.length }, to);
    },
    elements: { toArray: () => boxes },
  };
}

let openPages: CanvaPage[] = [];

/** Opens a design in this Canva. The app reads and changes the design that is open. */
export function openCanvaDesign(pages: CanvaPage[]) {
  openPages = pages;
}

type PageRef = { type: "absolute"; locked: false };

export async function openDesign(
  _target: unknown,
  callback: (session: unknown) => Promise<void>,
): Promise<void> {
  const pages = new Map<PageRef, CanvaPage>(
    openPages.map((page) => [{ type: "absolute", locked: false }, page]),
  );
  await callback({
    pageRefs: { toArray: () => [...pages.keys()] },
    helpers: {
      async openPage(ref: PageRef, onPage: (result: unknown) => Promise<void>) {
        await onPage({ page: { type: "absolute", locked: false, ...pages.get(ref) } });
        return { status: "executed" };
      },
    },
    sync: async () => {},
  });
}
