import { expect, test } from "vite-plus/test";

import { bindStrings, StringIndex, type ProjectString } from "./match-strings";

const string = (key: string, text: string, filePath = "en.json"): ProjectString => ({
  id: `${filePath}:${key}`,
  key,
  text,
  filePath,
});
const none = new Map<number, { key: string; sourcePath?: string }>();

test("finds strings by their text, whatever the spaces", () => {
  const index = new StringIndex([string("pay", "Pay your\n  invoice")]);
  const texts = [
    { id: 1, text: " Pay your invoice " },
    { id: 2, text: "Jane Example" },
    { id: 3, text: null },
  ];
  const bindings = bindStrings({ texts, pageKeys: none, index, choices: {} });
  expect(bindings.map(({ captureId, key }) => [captureId, key])).toEqual([[1, "pay"]]);
});

test("takes a text that is in several files from the file most of the page comes from", () => {
  const index = new StringIndex([
    string("old.save", "Save", "legacy.json"),
    string("save", "Save", "account.json"),
    string("title", "Your account", "account.json"),
    string("pay", "Pay now", "account.json"),
  ]);
  const texts = ["Save", "Your account", "Pay now"].map((text, id) => ({ id, text }));
  const [save] = bindStrings({ texts, pageKeys: none, index, choices: {} });
  expect(save).toMatchObject({ key: "save", filePath: "account.json" });
  expect(save!.candidates).toHaveLength(2);
});

test("puts the person's choice before the page's key, and that before the text", () => {
  const index = new StringIndex([string("a", "Save"), string("b", "Store")]);
  const texts = [1, 2, 3].map((id) => ({ id, text: "Save" }));
  const bindings = bindStrings({
    texts,
    pageKeys: new Map([
      [1, { key: "b" }],
      [2, { key: "b" }],
    ]),
    index,
    choices: { 2: { key: "c", filePath: null }, 3: null },
  });
  expect(bindings.map(({ captureId, key }) => [captureId, key])).toEqual([
    [1, "b"],
    [2, "c"],
  ]);
});

test("counts a version branch's copy of a string once", () => {
  const index = new StringIndex([string("save", "Save"), { ...string("save", "Save"), id: "2" }]);
  expect(index.withText("Save")).toHaveLength(1);
});
