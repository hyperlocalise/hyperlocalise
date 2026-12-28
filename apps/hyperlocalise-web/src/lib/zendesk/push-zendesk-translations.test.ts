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

import { hashZendeskText } from "./item-document";
import { decideZendeskPush } from "./push-zendesk-translations";

const text = { title: "Retours", body: "<p>Gratuit</p>" };
const other = { title: "Anciens retours", body: "<p>Payant</p>" };
const existing = (
  content: typeof text,
  state: { draft?: boolean; outdated?: boolean } = {},
): Parameters<typeof decideZendeskPush>[0]["existing"] => ({
  locale: "fr",
  ...content,
  draft: true,
  outdated: false,
  ...state,
});

function decide(input: Partial<Parameters<typeof decideZendeskPush>[0]>) {
  return decideZendeskPush({
    text,
    existing: undefined,
    record: undefined,
    sourceIsDraft: false,
    publish: false,
    overwriteRemoteChanges: false,
    ...input,
  });
}

describe("decideZendeskPush", () => {
  it("adds a language as a draft unless publishing is on", () => {
    expect(decide({})).toEqual({ action: "save", draft: true });
    expect(decide({ publish: true })).toEqual({ action: "save", draft: false });
    expect(decide({ publish: true, sourceIsDraft: true })).toEqual({ action: "save", draft: true });
  });

  it("leaves the same text alone, and publishes a draft of it when publishing is on", () => {
    expect(decide({ existing: existing(text) })).toEqual({ action: "skip", reason: "unchanged" });
    expect(decide({ existing: existing(text), publish: true })).toEqual({
      action: "save",
      draft: false,
    });
  });

  it("knows its own text after Zendesk has cleaned the HTML", () => {
    const cleaned = { ...text, body: "<p>Gratuit </p>" };
    expect(
      decide({
        existing: existing(cleaned),
        record: { seen: hashZendeskText(cleaned), sent: hashZendeskText(text) },
      }),
    ).toEqual({ action: "skip", reason: "unchanged" });
  });

  it("never changes a published translation while publishing is off", () => {
    const input = {
      existing: existing(other, { draft: false }),
      record: { seen: hashZendeskText(other) },
    };
    expect(decide(input)).toEqual({ action: "skip", reason: "translation_published" });
    expect(decide({ ...input, overwriteRemoteChanges: true })).toEqual({
      action: "skip",
      reason: "translation_published",
    });
  });

  it("never takes a published translation offline", () => {
    expect(
      decide({
        existing: existing(other, { draft: false }),
        record: { seen: hashZendeskText(other) },
        publish: true,
        sourceIsDraft: true,
      }),
    ).toEqual({ action: "save", draft: false });
  });

  it("keeps text that somebody changed in Zendesk, unless told to overwrite it", () => {
    const input = { existing: existing(other), record: { seen: hashZendeskText(text) } };
    expect(decide(input)).toEqual({ action: "skip", reason: "changed_in_zendesk" });
    expect(decide({ existing: existing(other) })).toEqual({
      action: "skip",
      reason: "changed_in_zendesk",
    });
    expect(decide({ ...input, overwriteRemoteChanges: true })).toEqual({
      action: "save",
      draft: true,
    });
  });

  it("replaces text it knows, empty text and outdated text", () => {
    const save = { action: "save", draft: true };
    expect(decide({ existing: existing(other), record: { seen: hashZendeskText(other) } })).toEqual(
      save,
    );
    expect(decide({ existing: existing({ title: " ", body: "" }) })).toEqual(save);
    expect(decide({ existing: existing(other, { outdated: true }) })).toEqual(save);
  });
});
