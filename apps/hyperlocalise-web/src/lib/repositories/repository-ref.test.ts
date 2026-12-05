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
  dedupeRepositoryRefs,
  parseRepositoryRefKey,
  repositoryCacheName,
  repositoryRefFromCacheName,
} from "./repository-ref";

describe("repository refs", () => {
  it("keeps bare GitHub cache names and prefixes other providers", () => {
    expect(repositoryCacheName({ provider: "github", fullName: "acme/web" })).toBe("acme/web");
    expect(repositoryCacheName({ provider: "gitlab", fullName: "acme/platform/web" })).toBe(
      "gitlab:acme/platform/web",
    );
    expect(repositoryRefFromCacheName("acme/web")).toEqual({
      provider: "github",
      fullName: "acme/web",
    });
    expect(repositoryRefFromCacheName("bitbucket:acme/web")).toEqual({
      provider: "bitbucket",
      fullName: "acme/web",
    });
  });

  it("rejects unknown providers and empty names", () => {
    expect(parseRepositoryRefKey("svn:acme/web")).toBeNull();
    expect(parseRepositoryRefKey("github:")).toBeNull();
    expect(parseRepositoryRefKey("acme/web")).toBeNull();
  });

  it("drops repeated repositories, keeping the first", () => {
    expect(
      dedupeRepositoryRefs([
        { provider: "github", fullName: "acme/web" },
        { provider: "gitlab", fullName: "acme/web" },
        { provider: "github", fullName: "acme/web" },
      ]),
    ).toEqual([
      { provider: "github", fullName: "acme/web" },
      { provider: "gitlab", fullName: "acme/web" },
    ]);
  });
});
