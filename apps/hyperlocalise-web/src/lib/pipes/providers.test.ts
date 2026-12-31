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

import { isPipesProviderSlug, pipesProvidersForCategory } from "./providers";

describe("pipes providers", () => {
  it("accepts catalog API-key slugs and rejects unknown ones", () => {
    expect(isPipesProviderSlug("ahrefs")).toBe(true);
    expect(isPipesProviderSlug("braze")).toBe(true);
    expect(isPipesProviderSlug("customer-io")).toBe(true);
    expect(isPipesProviderSlug("intercom")).toBe(true);
    expect(isPipesProviderSlug("google-drive")).toBe(true);
    expect(isPipesProviderSlug("linear")).toBe(true);
    expect(isPipesProviderSlug("unknown-provider")).toBe(false);
  });

  it("groups providers by integrations category", () => {
    expect(pipesProvidersForCategory("seo-tools")).toEqual([
      "ahrefs",
      "google-search-console",
      "similarweb",
    ]);
    expect(pipesProvidersForCategory("customer-engagement")).toEqual(
      expect.arrayContaining([
        "braze",
        "customer-io",
        "hubspot",
        "intercom",
        "mailchimp",
        "resend",
        "sendgrid",
      ]),
    );
    expect(pipesProvidersForCategory("cms")).toEqual(
      expect.arrayContaining(["sanity", "storyblok", "webflow"]),
    );
    expect(pipesProvidersForCategory("guidelines")).toEqual(["google-drive", "notion"]);
    expect(pipesProvidersForCategory("collaboration")).toEqual(["atlassian", "jira", "linear"]);
    expect(pipesProvidersForCategory("source-control")).toEqual(["bitbucket", "gitlab"]);
    expect(pipesProvidersForCategory("tms")).toEqual([
      "lokalise",
      "phrase",
      "phrase-us",
      "smartling",
    ]);
  });
});
