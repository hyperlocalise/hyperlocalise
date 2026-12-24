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
import type { Page } from "playwright";

/** What browsers report for a key that an input method took, whatever the key. */
const INPUT_METHOD_KEY_CODE = 229;

/** Bits of a DevTools key event. */
const MODIFIERS = { Control: 2, Meta: 4 } as const;

type KeyOptions = { modifier?: keyof typeof MODIFIERS };

/**
 * Types in the focused field as a Japanese, Chinese or Korean input method does: a word is composed
 * from letters, then accepted or cancelled, and Enter and Escape belong to the input method until
 * then. Playwright's keyboard types finished characters only, so this uses Chromium's DevTools, and
 * works in Chromium only.
 */
export async function openInputMethod(page: Page) {
  const devTools = await page.context().newCDPSession(page);

  /** Sends a key that the input method takes: the page sees it, but it types nothing. */
  const pressKey = async (key: "Enter" | "Escape", { modifier }: KeyOptions = {}) => {
    const event = {
      key,
      code: key,
      windowsVirtualKeyCode: INPUT_METHOD_KEY_CODE,
      modifiers: modifier ? MODIFIERS[modifier] : 0,
    };
    await devTools.send("Input.dispatchKeyEvent", { ...event, type: "rawKeyDown" });
    await devTools.send("Input.dispatchKeyEvent", { ...event, type: "keyUp" });
  };
  const compose = async (text: string) => {
    await devTools.send("Input.imeSetComposition", {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
  };
  const insert = async (text: string) => {
    await devTools.send("Input.insertText", { text });
  };

  return {
    /** Shows these letters as the word being composed, in place of the ones before. */
    compose,
    pressKey,
    /** Accepts the word with Enter as Chrome and Firefox do: the key comes before the word. */
    accept: async (word: string) => {
      await pressKey("Enter");
      await insert(word);
    },
    /**
     * Accepts the word with Enter as Safari does: the word comes first, so the key that follows no
     * longer says that a word is being composed. Only its key code tells.
     */
    acceptAsSafari: async (word: string) => {
      await insert(word);
      await pressKey("Enter");
    },
    /** Drops the word being composed with Escape. */
    cancel: async () => {
      await pressKey("Escape");
      await compose("");
    },
    close: () => devTools.detach(),
  };
}

export type InputMethod = Awaited<ReturnType<typeof openInputMethod>>;
