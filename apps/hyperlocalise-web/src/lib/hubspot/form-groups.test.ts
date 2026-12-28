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

import { buildFormDocument } from "./document";
import { withCopyGroupKeys, withSourceGroupKeys } from "./form-groups";

const part = (richText: string, ...names: string[]) => ({
  richText,
  fields: names.map((name) => ({ name })),
});
const form = (...fieldGroups: ReturnType<typeof part>[]) => ({ fieldGroups });

const source = form(part("<p>New</p>", "email"), part("<p>Trip</p>", "firstname", "vehicle"));
const copy = form(part("<p>Voyage</p>", "firstname", "vehicle"));

describe("form groups", () => {
  it("finds a part again by its fields when the copy has other parts", () => {
    expect(withSourceGroupKeys(buildFormDocument(copy), { source, copy })).toEqual({
      groups: { 1: { richText: "<p>Voyage</p>" } },
    });
    expect(withCopyGroupKeys(buildFormDocument(source), { source, copy })).toEqual({
      groups: { 0: { richText: "<p>Trip</p>" } },
    });
  });

  it("matches parts without fields by their order, unless the copy has more or fewer", () => {
    const texts = form(part("<p>One</p>"), part("<p>Two</p>"));
    const french = form(part("<p>Un</p>"), part("<p>Deux</p>"));
    const tree = buildFormDocument(french);
    expect(withSourceGroupKeys(tree, { source: texts, copy: french })).toEqual(tree);
    expect(
      withSourceGroupKeys(buildFormDocument(form(part("<p>Un</p>"))), {
        source: texts,
        copy: form(part("<p>Un</p>")),
      }),
    ).toEqual({});
  });

  it("leaves out a part that changed in HubSpot since the import", () => {
    const imported = buildFormDocument(form(part("<p>Trip</p>", "firstname", "vehicle")));
    expect(withCopyGroupKeys(imported, { source, copy, imported })).toEqual({});
  });
});
