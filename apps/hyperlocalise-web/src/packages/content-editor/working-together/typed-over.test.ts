// @vitest-environment happy-dom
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
import { runInAction, observable } from "mobx";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { ContentEditorTypedOver } from "./typed-over";

const cell = { sourcePath: "en.json", targetLocale: "fr", segmentId: "a" };

describe("ContentEditorTypedOver", () => {
  let list: Map<string, string>;
  let typedOver: ContentEditorTypedOver;
  const change = () => typedOver.changeOn(["a"], "fr");

  beforeEach(() => {
    list = observable.map({ a: "Reviews", b: "Jobs" });
    typedOver = new ContentEditorTypedOver((segmentId) => list.get(segmentId));
    typedOver.follow([cell]);
  });
  const read = (source: string) => runInAction(() => list.set("a", source));

  it("keeps the source the person typed over when the list reads a new one", () => {
    expect(change()).toBeUndefined();
    read("Translations");
    // More typing, here and elsewhere, does not make the new source the one they went by.
    typedOver.follow([cell, { ...cell, segmentId: "b" }]);
    expect(typedOver.sourceText("a", "fr")).toBe("Reviews");
    expect(change()).toMatchObject({ before: "Reviews", after: "Translations" });
    expect(typedOver.changeOn(["b"], "fr")).toBeUndefined();
  });

  it("goes by the new source once the person says that their text fits", () => {
    read("Translations");
    typedOver.accept(change()!);
    expect(change()).toBeUndefined();
    expect(typedOver.sourceText("a", "fr")).toBe("Translations");
    read("Strings");
    expect(change()).toMatchObject({ before: "Translations", after: "Strings" });
  });

  it("forgets a string whose text was saved or dropped", () => {
    read("Translations");
    typedOver.follow([]);
    expect(typedOver.sourceText("a", "fr")).toBeUndefined();
    typedOver.follow([cell]);
    expect(change()).toBeUndefined();
  });

  it("asks about the source a refused save names before the list has it", () => {
    typedOver.refuse(cell, { newerSource: "Translations", approve: true });
    expect(change()).toMatchObject({ after: "Translations", refused: { approve: true } });
    typedOver.accept(change()!);
    // The list still has the old source, which is no change.
    expect(change()).toBeUndefined();
    typedOver.refuse(cell, { newerSource: "Strings", approve: true });
    expect(change()).toMatchObject({ before: "Translations", after: "Strings" });
    read("Strings ");
    expect(change()).toMatchObject({ after: "Strings " });
    typedOver.accept(change()!);
    expect(change()).toBeUndefined();
  });

  it("ignores spaces around the text, as the server does", () => {
    read(" Reviews\n");
    expect(change()).toBeUndefined();
  });
});
