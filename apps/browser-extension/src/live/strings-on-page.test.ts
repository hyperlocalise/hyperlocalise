import { expect, test } from "vite-plus/test";

import type { Translation } from "../api/client";
import { StringIndex } from "../page/match-strings";

import { entriesFor, stringsOnPage } from "./strings-on-page";

const index = new StringIndex([
  { id: "s1", key: "pay", text: "Pay now", filePath: "en.json" },
  { id: "s2", key: "title", text: "Account", filePath: "en.json" },
]);
const text = (id: number, value: string, key: string | null = null) => ({
  id,
  text: value,
  key,
  sourcePath: null,
});

test("lists a string once, with every place it is shown", () => {
  const strings = stringsOnPage(
    [text(1, "Pay now"), text(2, "Jane"), text(3, " Pay now "), text(4, "Mon compte", "title")],
    index,
  );
  expect(strings.map(({ string, ids }) => [string.id, ids])).toEqual([
    ["s1", [1, 3]],
    ["s2", [4]],
  ]);
});

test("leaves out keys the project does not have", () => {
  expect(stringsOnPage([text(1, "Hello", "unknown")], index)).toEqual([]);
});

test("shows the draft before the translation, and the page's text when there is neither", () => {
  const strings = stringsOnPage([text(1, "Pay now"), text(2, "Account")], index);
  const payer = { stringId: "s1", text: "Payer" } as Translation;
  const translations = new Map([["s1", payer]]);
  const shown = (drafts: [string, string][], on = true) =>
    entriesFor(strings, translations, new Map(drafts), on).map((entry) => entry.text);
  expect(shown([])).toEqual(["Payer", null]);
  expect(shown([["s1", "Régler"]])).toEqual(["Régler", null]);
  expect(shown([["s1", " "]])).toEqual([null, null]);
  expect(shown([], false)).toEqual([null, null]);
});
