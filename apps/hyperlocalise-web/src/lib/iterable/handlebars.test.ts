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
  ITERABLE_HANDLEBARS_PATTERN,
  protectIterableHandlebars,
  restoreIterableHandlebars,
} from "./handlebars";

describe("iterable handlebars", () => {
  it("leaves variables in sentences, and takes out the tags that stand alone", () => {
    const source =
      "<title>{{subject}}</title><p>Hello {{firstName}}</p>{{#if vip}}<p>Lounge</p>{{/if}}";
    const { text, tokens } = protectIterableHandlebars(source);
    expect(text).toContain("<p>Hello {{firstName}}</p>");
    expect(tokens).toEqual(["<title>{{subject}}</title>", "{{#if vip}}", "{{/if}}"]);
    expect(restoreIterableHandlebars(text, tokens)).toBe(source);
  });

  it("finds each kind of variable", () => {
    const found = "{{firstName}} {{{html}}} {{#if vip}} {% if x %}".match(
      new RegExp(ITERABLE_HANDLEBARS_PATTERN, "g"),
    );
    expect(found).toEqual(["{{firstName}}", "{{{html}}}", "{{#if vip}}"]);
  });
});
