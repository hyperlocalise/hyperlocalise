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

import { env } from "@/lib/env";

import {
  buildContentfulWebhookCallbackUrl,
  buildContentfulProviderWebhookFilters,
  buildContentfulProviderWebhookName,
  contentfulWebhookCallbackUrl,
} from "./webhook-provider";

describe("contentful webhook provider helpers", () => {
  it("builds callback URLs from the public app base", () => {
    expect(contentfulWebhookCallbackUrl("subscription-1")).toBe(
      buildContentfulWebhookCallbackUrl(env.HYPERLOCALISE_PUBLIC_APP_URL!, "subscription-1"),
    );
  });

  it("builds callback URLs without double slashes when the public app base ends with a slash", () => {
    expect(
      buildContentfulWebhookCallbackUrl("https://www.hyperlocalise.com/", "subscription-1"),
    ).toBe("https://www.hyperlocalise.com/api/webhooks/contentful/subscription-1");
  });

  it("builds provider webhook names and filters", () => {
    expect(buildContentfulProviderWebhookName("Help Center")).toBe("Hyperlocalise: Help Center");
    const environment = { equals: [{ doc: "sys.environment.sys.id" }, "staging"] };
    expect(
      buildContentfulProviderWebhookFilters({ environmentId: "staging", contentTypeIds: [] }),
    ).toEqual([environment]);
    expect(
      buildContentfulProviderWebhookFilters({
        environmentId: "staging",
        contentTypeIds: ["article", "blogPost"],
      }),
    ).toEqual([environment, { in: [{ doc: "sys.contentType.sys.id" }, ["article", "blogPost"]] }]);
  });
});
