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
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";

import {
  buildDefaultContentSyncTriggerMode,
  contentSyncProviderSchema,
  contentSyncNeedsPathTemplate,
  contentSyncNeedsProviderFolder,
  defaultContentSyncName,
  defaultContentSyncProjectFolder,
} from "./content-sync-types";

describe("content sync defaults", () => {
  it("asks git providers for a language path template and a folder", () => {
    expect(contentSyncNeedsPathTemplate("gitlab")).toBe(true);
    expect(contentSyncNeedsPathTemplate("github")).toBe(true);
    expect(contentSyncNeedsPathTemplate("contentful")).toBe(false);
    expect(contentSyncNeedsProviderFolder("gitlab")).toBe(true);
    expect(contentSyncNeedsProviderFolder("github")).toBe(true);
    expect(contentSyncNeedsProviderFolder("contentful")).toBe(false);
  });

  it("builds a project folder from the provider and a cleaned resource key", () => {
    expect(defaultContentSyncProjectFolder({ provider: "gitlab", resourceKey: "/acme/web/" })).toBe(
      "gitlab/acme/web",
    );
    expect(
      defaultContentSyncProjectFolder({
        provider: "github",
        resourceKey: "acme/web pages",
      }),
    ).toBe("github/acme/web-pages");
    expect(defaultContentSyncProjectFolder({ provider: "gitlab", resourceKey: "   " })).toBe(
      "gitlab",
    );
    expect(defaultContentSyncName({ provider: "gitlab", resourceKey: "acme/web" })).toBe(
      "Sync acme/web",
    );
    expect(buildDefaultContentSyncTriggerMode("gitlab")).toBe("manual");
    expect(buildDefaultContentSyncTriggerMode("github")).toBe("github");
  });
});

describe("the public API", () => {
  it("lists every provider in its description of a content sync", () => {
    const spec = parse(
      readFileSync(
        path.resolve(import.meta.dirname, "../../../../../public-api/openapi.yaml"),
        "utf8",
      ),
    );
    const { provider } = spec.components.schemas.ContentSync.properties.sync.properties;
    expect(new Set(provider.enum)).toEqual(new Set([...contentSyncProviderSchema.options, null]));
  });
});
