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

import { isErr, isOk } from "@/lib/primitives/result/results";

import {
  normalizeStoredContentSyncConfig,
  resolveContentSyncRepositoryTarget,
  resolveContentSyncTriggerConfig,
  validateContentSyncConfig,
} from "./content-sync-config";
import { PROJECT_CONTENT_SYNC_PROVIDERS, type ContentSyncConfig } from "./content-sync-types";

const githubConfig: ContentSyncConfig = {
  provider: "github",
  connectionId: "22222222-2222-4222-8222-222222222222",
  resourceKey: "acme/web",
  providerFolder: "locales",
  projectFolder: "github/acme/web",
  pathTemplate: "{{locale}}.json",
};

describe("content sync config", () => {
  it("defaults GitHub triggers to every push branch", () => {
    expect(resolveContentSyncTriggerConfig(githubConfig)).toEqual({
      mode: "github",
      branches: ["**"],
      events: ["push"],
    });
    expect(resolveContentSyncRepositoryTarget(githubConfig)).toEqual({
      kind: "github",
      githubInstallationRepositoryId: githubConfig.connectionId,
    });
  });

  it("requires a provider folder for git and a project folder for every provider", () => {
    const missingProviderFolder = validateContentSyncConfig({
      ...githubConfig,
      providerFolder: "",
    });
    expect(isErr(missingProviderFolder)).toBe(true);
    if (isErr(missingProviderFolder)) {
      expect(missingProviderFolder.error.code).toBe("content_sync_provider_folder_required");
    }

    const missingProjectFolder = validateContentSyncConfig({
      ...githubConfig,
      projectFolder: "",
    });
    expect(isErr(missingProjectFolder)).toBe(true);

    const contentful = validateContentSyncConfig({
      provider: "contentful",
      connectionId: githubConfig.connectionId,
      resourceKey: "space-1",
      providerFolder: "",
      projectFolder: "contentful/space-1",
    });
    // Contentful has its own connector; a content sync naming it could never run.
    expect(isErr(contentful) && contentful.error.code).toBe("content_sync_provider_not_ready");
  });

  it("requires a safe path template for GitLab and keeps its settings", () => {
    const gitlab: ContentSyncConfig = {
      provider: "gitlab",
      connectionId: "42",
      resourceKey: "acme/web",
      providerFolder: "locales/",
      projectFolder: "gitlab/acme/web",
    };
    const missing = validateContentSyncConfig(gitlab);
    expect(isErr(missing) && missing.error.code).toBe("content_sync_path_template_required");

    const unsafe = validateContentSyncConfig({ ...gitlab, pathTemplate: "../{{locale}}.json" });
    expect(isErr(unsafe) && unsafe.error.code).toBe("content_sync_folder_invalid");
    for (const pathTemplate of ["*.json", "{locale}.json", "*a*a*{{locale}}.json"]) {
      const invalid = validateContentSyncConfig({ ...gitlab, pathTemplate });
      expect(isErr(invalid) && invalid.error.code).toBe("content_sync_path_template_invalid");
    }

    const valid = validateContentSyncConfig({
      ...gitlab,
      branch: " main ",
      pathTemplate: "/{{locale}}/pages/*.html/",
    });
    expect(isOk(valid) && valid.value).toEqual({
      ...gitlab,
      providerFolder: "locales",
      branch: "main",
      pathTemplate: "{{locale}}/pages/*.html",
    });
    expect(normalizeStoredContentSyncConfig({ ...gitlab, branch: "" })).toEqual({
      ...gitlab,
      providerFolder: "locales",
    });
    expect(
      normalizeStoredContentSyncConfig({ ...gitlab, commitMessage: " WEB-12 Texts " }),
    ).toMatchObject({ commitMessage: "WEB-12 Texts" });
    expect(normalizeStoredContentSyncConfig({ ...gitlab, commitMessage: " " })).not.toHaveProperty(
      "commitMessage",
    );
  });

  it("asks a Bitbucket sync for a folder and language file paths, and runs it by hand", () => {
    const bitbucket: ContentSyncConfig = {
      provider: "bitbucket",
      connectionId: "{11111111-1111-4111-8111-111111111111}",
      resourceKey: "acme/web",
      providerFolder: "locales",
      projectFolder: "bitbucket/acme/web",
    };

    const missingTemplate = validateContentSyncConfig(bitbucket);
    expect(isErr(missingTemplate) && missingTemplate.error.code).toBe(
      "content_sync_path_template_required",
    );
    const missingFolder = validateContentSyncConfig({
      ...bitbucket,
      providerFolder: "",
      pathTemplate: "{{locale}}.json",
    });
    expect(isErr(missingFolder) && missingFolder.error.code).toBe(
      "content_sync_provider_folder_required",
    );
    expect(isOk(validateContentSyncConfig({ ...bitbucket, pathTemplate: "{{locale}}.json" }))).toBe(
      true,
    );
    expect(resolveContentSyncTriggerConfig(bitbucket)).toEqual({ mode: "manual" });
    expect(resolveContentSyncRepositoryTarget(bitbucket)).toEqual({ kind: "none" });
  });

  it("asks a Contentful sync for content types, and runs it for projects only", () => {
    const contentful: ContentSyncConfig = {
      provider: "contentful",
      connectionId: "22222222-2222-4222-8222-222222222222",
      resourceKey: "Marketing site",
      providerFolder: "",
      projectFolder: "contentful/marketing",
      contentTypeIds: ["article"],
    };
    expect(isOk(validateContentSyncConfig(contentful, PROJECT_CONTENT_SYNC_PROVIDERS))).toBe(true);
    const without = validateContentSyncConfig(
      { ...contentful, contentTypeIds: [] },
      PROJECT_CONTENT_SYNC_PROVIDERS,
    );
    expect(isErr(without) && without.error.code).toBe("content_sync_content_types_required");
    const inAutomation = validateContentSyncConfig(contentful);
    expect(isErr(inAutomation) && inAutomation.error.code).toBe("content_sync_provider_not_ready");
  });
});
