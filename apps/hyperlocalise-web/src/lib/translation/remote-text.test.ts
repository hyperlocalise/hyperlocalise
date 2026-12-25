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

import { hashStoryblokTranslationMap } from "@/lib/storyblok/document-json";
import { hashWebflowTranslationMap } from "@/lib/webflow/document-json";

import { isKnownRemoteText, recordRemoteText } from "./remote-text";

const texts = { title: "Retours", body: "Renvoyez-le." };

describe("isKnownRemoteText", () => {
  it("knows the recorded texts, also after a field was removed", () => {
    const record = recordRemoteText(texts);
    expect(isKnownRemoteText(texts, record)).toBe(true);
    expect(isKnownRemoteText({ title: "Retours" }, record)).toBe(true);
    expect(isKnownRemoteText({}, undefined)).toBe(true);
  });

  it("notices text that somebody changed or added", () => {
    const record = recordRemoteText(texts);
    expect(isKnownRemoteText({ ...texts, title: "Les retours" }, record)).toBe(false);
    expect(isKnownRemoteText({ ...texts, note: "Nouveau" }, record)).toBe(false);
    expect(isKnownRemoteText(texts, undefined)).toBe(false);
  });

  it("reads the records that hold one hash of every field", () => {
    for (const record of [hashWebflowTranslationMap(texts), hashStoryblokTranslationMap(texts)]) {
      expect(isKnownRemoteText({ body: texts.body, title: texts.title }, record)).toBe(true);
      expect(isKnownRemoteText({ title: "Retours" }, record)).toBe(false);
    }
  });
});
