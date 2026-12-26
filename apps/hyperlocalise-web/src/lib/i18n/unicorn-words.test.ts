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

import { unicornDoneWord, unicornGreeting } from "./unicorn-words";

const at = (iso: string) => Date.parse(iso);

describe("unicornGreeting", () => {
  it.each([
    ["2026-03-18T04:59:00Z", "Bonsoir"],
    ["2026-03-18T05:00:00Z", "Bonjour"],
    ["2026-03-18T17:59:00Z", "Bonjour"],
    ["2026-03-18T18:00:00Z", "Bonsoir"],
    ["2026-03-18T00:00:00Z", "Bonsoir"],
  ])("follows the clock at %s", (time, text) => {
    expect(unicornGreeting({ locales: ["fr-FR"], now: at(time), timeZone: "UTC" })).toEqual({
      locale: "fr-FR",
      text,
    });
  });

  it("uses the reader's time zone", () => {
    const now = at("2026-03-18T23:00:00Z");
    expect(unicornGreeting({ locales: ["ja-JP"], now, timeZone: "Asia/Tokyo" })?.text).toBe(
      "おはようございます",
    );
  });

  it("takes turns through the languages, one a day", () => {
    const locales = ["vi-VN", "de-DE", "ja-JP"];
    const pick = (iso: string) =>
      unicornGreeting({ locales, now: at(iso), timeZone: "UTC" })?.locale;
    const days = ["2026-03-18", "2026-03-19", "2026-03-20"].map((day) => pick(`${day}T09:00:00Z`));
    expect(new Set(days)).toEqual(new Set(locales));
    expect(pick("2026-03-18T21:00:00Z")).toBe(days[0]);
  });

  it("skips languages it has no words for", () => {
    const now = at("2026-03-18T09:00:00Z");
    expect(unicornGreeting({ locales: ["xx", "is-IS", "de-AT"], now })?.locale).toBe("de-AT");
    expect(unicornGreeting({ locales: ["is-IS", "not a locale"], now })).toBeNull();
  });
});

describe("unicornDoneWord", () => {
  it("knows a language in any region, but keeps Chinese scripts apart", () => {
    expect(unicornDoneWord("pt-BR")).toBe("Pronto!");
    expect(unicornDoneWord("zh_CN")).toBe("完成！");
    expect(unicornDoneWord("zh-TW")).toBeNull();
    expect(unicornDoneWord("is-IS")).toBeNull();
  });
});
