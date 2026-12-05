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
  additionalRepositoryPath,
  buildAdditionalRepositoriesInstructions,
} from "./additional-repositories";

describe("additionalRepositoryPath", () => {
  it("places each repository under its provider folder", () => {
    expect(additionalRepositoryPath({ provider: "gitlab", fullName: "acme/platform/web" })).toBe(
      ".hyperlocalise-repos/gitlab/acme/platform/web",
    );
  });

  it("refuses names that would leave the folder", () => {
    expect(additionalRepositoryPath({ provider: "github", fullName: "acme/../../etc" })).toBeNull();
    expect(additionalRepositoryPath({ provider: "github", fullName: "acme web/x" })).toBeNull();
    expect(additionalRepositoryPath({ provider: "github", fullName: "single" })).toBeNull();
  });
});

describe("buildAdditionalRepositoriesInstructions", () => {
  it("names each cloned repository's path and the ones that failed", () => {
    const text = buildAdditionalRepositoriesInstructions(
      [
        {
          repository: { provider: "github", fullName: "acme/ios" },
          path: ".hyperlocalise-repos/github/acme/ios",
        },
      ],
      [{ provider: "bitbucket", fullName: "acme/android" }],
    );
    expect(text).toContain("github:acme/ios at ./.hyperlocalise-repos/github/acme/ios");
    expect(text).toContain("could not be opened");
    expect(text).toContain("bitbucket:acme/android");
    expect(buildAdditionalRepositoriesInstructions([], [])).toBeNull();
  });
});
