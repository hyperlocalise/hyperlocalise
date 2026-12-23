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

import { yamlLocaleRootAliases, yamlRootNamesLocale } from "./yaml-locale-root";

describe("yamlRootNamesLocale", () => {
  it.each([
    ["en-US", "en-US", true],
    ["en_us", "en-US", true],
    ["en", "en-US", true],
    ["en-GB", "en-US", false],
    ["home", "en-US", false],
    ["", "en-US", false],
  ])("%s for %s", (root, locale, expected) => {
    expect(yamlRootNamesLocale(root, locale)).toBe(expected);
  });
});

describe("yamlLocaleRootAliases", () => {
  it.each(["fr", "fr-FR", "fr_FR"])("maps the keys under %s: to the source's", (root) => {
    expect(yamlLocaleRootAliases([`${root}.title`, `${root}.days[0]`], "en", "fr-FR")).toEqual({
      [`${root}.title`]: "en.title",
      [`${root}.days[0]`]: "en.days[0]",
    });
  });

  it.each([
    ["keys of the source's own root", ["en.title"]],
    ["another language", ["de.title"]],
    ["more than one root", ["fr.title", "home.title"]],
    ["no entries", []],
  ])("gives nothing for %s", (_name, keys) => {
    expect(yamlLocaleRootAliases(keys, "en", "fr-FR")).toBeUndefined();
  });
});
