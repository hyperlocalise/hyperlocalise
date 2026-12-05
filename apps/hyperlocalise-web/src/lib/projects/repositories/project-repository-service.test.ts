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

import { matchesPathHint, rankProjectRepositoriesForPath } from "./project-repository-service";

describe("matchesPathHint", () => {
  it("matches folder globs, file-name globs anywhere, and comma lists", () => {
    expect(matchesPathHint("ios/**", "ios/App/Localizable.strings")).toBe(true);
    expect(matchesPathHint("ios/**", "android/res/values/strings.xml")).toBe(false);
    expect(matchesPathHint("*.strings", "ios/App/Localizable.strings")).toBe(true);
    expect(matchesPathHint("web/*.json, *.xml", "android/res/values/strings.xml")).toBe(true);
    expect(matchesPathHint("web/*.json", "web/nested/en.json")).toBe(false);
    expect(matchesPathHint("locales", "locales/en.json")).toBe(true);
  });

  it("matches nothing without a hint", () => {
    expect(matchesPathHint(null, "locales/en.json")).toBe(false);
    expect(matchesPathHint("  ", "locales/en.json")).toBe(false);
  });
});

describe("rankProjectRepositoriesForPath", () => {
  it("puts repositories whose hint matches first and keeps the rest in order", () => {
    const repositories = [
      { fullName: "acme/web", pathHint: "web/**" },
      { fullName: "acme/core", pathHint: null },
      { fullName: "acme/ios", pathHint: "*.strings" },
    ];
    expect(
      rankProjectRepositoriesForPath(repositories, "ios/Localizable.strings").map(
        (repository) => repository.fullName,
      ),
    ).toEqual(["acme/ios", "acme/web", "acme/core"]);
  });
});
