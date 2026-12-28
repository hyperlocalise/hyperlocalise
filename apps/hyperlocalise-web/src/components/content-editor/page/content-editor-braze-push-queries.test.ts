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
  isBrazeCampaignSourcePath,
  isBrazeSourcePath,
  isBrazeTemplateSourcePath,
} from "@/lib/braze/source-paths";

import { brazeItemTitleFromSourcePath } from "./content-editor-braze-push-queries";

describe("brazeItemTitleFromSourcePath", () => {
  it("uses the HTML filename", () => {
    expect(brazeItemTitleFromSourcePath("braze/templates/welcome-email.html")).toBe(
      "welcome-email",
    );
    expect(brazeItemTitleFromSourcePath("braze/content-blocks/hero-promo.html")).toBe("hero-promo");
    expect(brazeItemTitleFromSourcePath("braze/campaigns/welcome/email-a.json")).toBe("email-a");
  });

  it("classifies Braze source paths for Push and Ingest matching", () => {
    expect(isBrazeTemplateSourcePath("braze/templates/welcome-email.html")).toBe(true);
    expect(isBrazeCampaignSourcePath("braze/campaigns/welcome/email-a.json")).toBe(true);
    expect(isBrazeCampaignSourcePath("braze/templates/welcome-email.html")).toBe(false);
    expect(isBrazeSourcePath("locales/en.json")).toBe(false);
  });
});
