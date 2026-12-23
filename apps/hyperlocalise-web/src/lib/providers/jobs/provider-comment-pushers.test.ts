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
  getTmsProviderActionCapability,
  providerSupportsTmsAction,
} from "@/lib/providers/capabilities/tms-capabilities";

import { providerSupportsCommentPush } from "@/lib/providers/adapters/tms-provider-registry";

describe("providerSupportsCommentPush", () => {
  it.each([
    ["smartling", true],
    ["crowdin", true],
    ["lokalise", true],
    ["phrase", false],
  ] as const)("says whether an agent can comment on %s", (provider, supported) => {
    expect(providerSupportsCommentPush(provider)).toBe(supported);
  });
});

describe("unsupported comment capability behavior", () => {
  it("keeps Phrase comment writing visible but disabled because agents cannot comment there", () => {
    expect(providerSupportsTmsAction("lokalise", "comments.write")).toBe(true);
    expect(providerSupportsCommentPush("lokalise")).toBe(true);

    expect(providerSupportsTmsAction("phrase", "comments.write")).toBe(true);
    expect(providerSupportsCommentPush("phrase")).toBe(false);
    expect(getTmsProviderActionCapability("phrase", "comments.write")).toMatchObject({
      supported: true,
      ui: {
        state: "disabled",
        disabledReason:
          "This provider connector does not support writing comments back to the TMS yet.",
      },
    });
  });
});
