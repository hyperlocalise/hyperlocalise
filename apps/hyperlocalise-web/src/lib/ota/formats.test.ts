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
import { describe, expect, it } from "vite-plus/test";

import { findAndroidResourceNameCollisions, serializeOtaFile, toOtaPublicFormat } from "./formats";
import { parseAndroidStrings } from "./android-strings";
import { exportPathFromSourcePath, findExportPathCollisions } from "./export-path";

describe("ota formats", () => {
  it("maps storage enums to public format names", () => {
    expect(toOtaPublicFormat("json")).toBe("json");
    expect(toOtaPublicFormat("android_xml")).toBe("android-xml");
    expect(toOtaPublicFormat("ios_strings")).toBe("ios-strings");
  });

  it("serializes empty and populated files", () => {
    expect(serializeOtaFile("json", []).toString("utf8")).toBe("{}");
    expect(serializeOtaFile("android_xml", []).toString("utf8")).toContain("<resources>");
    expect(serializeOtaFile("ios_strings", []).toString("utf8")).toBe("");
    expect(serializeOtaFile("json", [{ key: "hi", text: "Hello" }]).toString("utf8")).toBe(
      JSON.stringify({ hi: "Hello" }),
    );
    expect(
      serializeOtaFile("android_xml", [{ key: "a.b", text: "Hi" }]).toString("utf8"),
    ).toContain('name="a_b"');
    expect(
      serializeOtaFile("ios_strings", [{ key: "hi", text: 'say "hi"' }]).toString("utf8"),
    ).toContain('"hi" = "say \\"hi\\"";');
  });
});

describe("Android strings", () => {
  const strings = (entries: { key: string; text: string }[], sourcePath?: string) =>
    serializeOtaFile("android_xml", entries, { sourcePath }).toString("utf8");

  it.each([
    ["an apostrophe", "Don't", String.raw`Don\'t`],
    ["a double quote", 'Say "hi"', String.raw`Say \"hi\"`],
    ["a leading @", "@you", String.raw`\@you`],
    ["a leading ?", "?", String.raw`\?`],
    ["a format argument", "%1$s of %2$d%%", "%1$s of %2$d%%"],
    ["a new line", "one\ntwo", String.raw`one\ntwo`],
    ["a backslash", String.raw`C:\new`, String.raw`C:\\new`],
    ["spaces", " a  b ", String.raw`\u0020a\u0020 b\u0020`],
    ["markup", "a <b> & c", "a &lt;b&gt; &amp; c"],
  ])("escapes %s in plain text and reads it back", (_name, text, written) => {
    const body = strings([{ key: "key", text }], "locales/en.json");
    expect(body).toContain(`<string name="key">${written}</string>`);
    expect(parseAndroidStrings(body).get("key")).toBe(text);
  });

  it.each([
    ["an escaped apostrophe", String.raw`Don\'t`, String.raw`Don\'t`, "Don't"],
    ["an apostrophe a translator typed", "L'été", String.raw`L\'été`, "L'été"],
    ["quoted text", `"  it's  "`, `"  it's  "`, "  it's  "],
    [
      "markup",
      `<b>it's</b> <a href="x">y</a>`,
      `<b>it\\'s</b> <a href="x">y</a>`,
      `<b>it's</b> <a href="x">y</a>`,
    ],
    ["an entity", "a &amp; b", "a &amp; b", "a & b"],
    ["broken markup", "a <b> & c", "a &lt;b&gt; &amp; c", "a <b> & c"],
    ["another string's name", "@string/app_name", "@string/app_name", "@string/app_name"],
    ["a mention", "@you there", String.raw`\@you there`, "@you there"],
    ["indented lines", "one\n        two", "one\n        two", "one two"],
  ])("keeps %s of an Android file", (_name, text, written, shown) => {
    const body = strings([{ key: "key", text }], "app/src/main/res/values/strings.xml");
    expect(body).toContain(`<string name="key">${written}</string>`);
    expect(parseAndroidStrings(body).get("key")).toBe(shown);
  });

  it("declares the namespace of protected parts", () => {
    const text = '<xliff:g id="n">%d</xliff:g> left';
    const body = strings([{ key: "key", text }], "res/values/strings.xml");
    expect(body).toContain('<resources xmlns:xliff="urn:oasis:names:tc:xliff:document:1.2">');
    expect(body).toContain(text);
  });

  it("writes plural forms as one plural, in place and in order", () => {
    const body = strings(
      [
        { key: "before", text: "b" },
        { key: "cart.items.other", text: "%d items" },
        { key: "after", text: "a" },
        { key: "cart.items.one", text: "%d item" },
      ],
      "res/values/strings.xml",
    );
    expect(body.split("\n").slice(2, -2)).toEqual([
      '    <string name="before">b</string>',
      '    <plurals name="cart_items">',
      '        <item quantity="one">%d item</item>',
      '        <item quantity="other">%d items</item>',
      "    </plurals>",
      '    <string name="after">a</string>',
    ]);
    expect([...parseAndroidStrings(body).keys()]).toEqual([
      "before",
      "cart_items_one",
      "cart_items_other",
      "after",
    ]);
  });

  it("knows a plural by all the file's keys, not only the approved ones", () => {
    const one = [{ key: "items.one", text: "1" }];
    const keys = ["items.one", "items.other"];
    expect(
      serializeOtaFile("android_xml", one, { sourcePath: "a.yml", keys }).toString("utf8"),
    ).toContain('<plurals name="items">');
    expect(strings(one, "a.yml")).toContain('<string name="items_one">');
    expect(strings([{ key: "menu.other", text: "Other" }], "a.yml")).toContain(
      '<string name="menu_other">',
    );
  });
});

describe("findAndroidResourceNameCollisions", () => {
  it("groups keys that map to one Android resource name", () => {
    expect(findAndroidResourceNameCollisions(["b.c", "a/b", "a.b", "a_b", "b_d", "a.b"])).toEqual([
      { name: "a_b", keys: ["a.b", "a/b", "a_b"] },
    ]);
    expect(findAndroidResourceNameCollisions(["a.b", "a.c"])).toEqual([]);
  });
});

describe("exportPathFromSourcePath", () => {
  it("uses the basename and reports collisions", () => {
    expect(exportPathFromSourcePath("locales/en/messages.json")).toBe("/messages.json");
    expect(
      findExportPathCollisions(["locales/en/messages.json", "locales/fr/messages.json"]),
    ).toEqual(["/messages.json"]);
  });
});
