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
import { expect, it } from "vite-plus/test";

import { KEEP_ALL } from "../differing-texts";
import { checkoutText, openText, saveText } from "../differing-texts.fixture";
import { ChoosingStore } from "./choosing-store";

const TEXTS = [openText, saveText, checkoutText];

it("marks only a single approved translation for people", () => {
  const store = new ChoosingStore();
  expect(TEXTS.map((text) => store.markedFor(text))).toEqual([null, "save-1", null]);
});

it("moves the mark around the translations", () => {
  const store = new ChoosingStore();
  store.moveMark(openText, -1);
  expect(store.markedFor(openText)).toBe("open-2");
  store.moveMark(openText, 1);
  expect(store.markedFor(openText)).toBe("open-1");
});

it("skips to the next open text and comes round to the first", () => {
  const store = new ChoosingStore();
  store.decide(TEXTS, "save", KEEP_ALL, false);
  expect(store.current(TEXTS)?.id).toBe("checkout");
  store.skip(TEXTS, false);
  expect(store.current(TEXTS)?.id).toBe("open");
  store.decide(TEXTS, "open", KEEP_ALL, false);
  expect(store.canSkip(TEXTS)).toBe(false);
  store.decide(TEXTS, "checkout", KEEP_ALL, false);
  expect(store.current(TEXTS)).toBeNull();
});

it("asks about texts that load after the last one was decided", () => {
  const store = new ChoosingStore();
  store.decide([openText], "open", KEEP_ALL, false);
  expect(store.current([openText])).toBeNull();
  expect(store.current(TEXTS)?.id).toBe("save");
});
