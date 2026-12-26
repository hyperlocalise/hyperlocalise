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

import {
  decodeTextFile,
  hasLostCharacters,
  isUnreadableTextFile,
  withoutGettextByteOrderMark,
} from "./text-file-encoding";

const latin1 = (text: string) => Buffer.from(text, "latin1");
const utf16 = (text: string) => Buffer.from(`\uFEFF${text}`, "utf16le");

describe("isUnreadableTextFile", () => {
  it("refuses text that is not UTF-8", () => {
    expect(isUnreadableTextFile("prices.csv", latin1("key,value\ntitle,Café"))).toBe(true);
    expect(isUnreadableTextFile("prices.csv", utf16("key,value"))).toBe(true);
    expect(isUnreadableTextFile("Localizable.strings", latin1(`"a" = "Café";`))).toBe(true);
  });

  it("accepts UTF-8, the encodings Apple and Java use, and files that are not text", () => {
    expect(isUnreadableTextFile("prices.csv", Buffer.from("\uFEFFkey,value\ntitle,Café"))).toBe(
      false,
    );
    expect(isUnreadableTextFile("Localizable.strings", utf16(`"a" = "Café";`))).toBe(false);
    expect(isUnreadableTextFile("Localizable.strings", utf16(`"a" = "é";`).swap16())).toBe(false);
    expect(isUnreadableTextFile("messages.properties", latin1("a=Café"))).toBe(false);
    expect(isUnreadableTextFile("report.docx", latin1("PK\u00e9"))).toBe(false);
    expect(isUnreadableTextFile("intro.lottie", latin1("PK\u00e9"))).toBe(false);
  });
});

describe("decodeTextFile", () => {
  it.each([
    ["Localizable.strings", utf16("Café 😀")],
    ["Localizable.strings", utf16("Café 😀").swap16()],
    ["messages.json", Buffer.from("\uFEFFCafé 😀")],
  ])("shows %s without its byte order mark", (filename, content) => {
    expect(decodeTextFile(filename, content)).toBe("Café 😀");
  });

  it("reads ISO-8859-1 .properties", () => {
    expect(decodeTextFile("messages.properties", latin1("a=Café"))).toBe("a=Café");
  });
});

describe("hasLostCharacters", () => {
  it("finds the replacement character in plain and annotated entries", () => {
    expect(hasLostCharacters({ title: "Caf\uFFFD" })).toBe(true);
    expect(hasLostCharacters({ title: { text: "Caf\uFFFD" } })).toBe(true);
    expect(hasLostCharacters({ title: "Café" })).toBe(false);
  });
});

describe("withoutGettextByteOrderMark", () => {
  it("changes only gettext files that have the mark", () => {
    const marked = Buffer.from('\uFEFFmsgid "Pay"');
    expect(withoutGettextByteOrderMark("app.po", marked).toString()).toBe('msgid "Pay"');
    expect(withoutGettextByteOrderMark("app.pot", Buffer.from("msgid")).toString()).toBe("msgid");
    expect(withoutGettextByteOrderMark("app.json", marked)).toBe(marked);
  });
});
