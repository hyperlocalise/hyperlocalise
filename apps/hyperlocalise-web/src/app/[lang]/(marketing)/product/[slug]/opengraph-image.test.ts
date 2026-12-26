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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { productSlugs } from "@/components/marketing/product/product-page-content";
import { createMarketingOgImage } from "@/lib/og/create-marketing-og-image";

import Image from "./opengraph-image";

vi.mock("@/lib/og/create-marketing-og-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/og/create-marketing-og-image")>()),
  createMarketingOgImage: vi.fn(),
}));

// On the server, a "use client" messages module has no readable descriptors.
vi.mock("@/components/marketing/product/product-page-content.messages", () => ({
  productPageMessages: {},
}));

const createImage = vi.mocked(createMarketingOgImage);

describe("product Open Graph image", () => {
  beforeEach(() => {
    createImage.mockClear();
  });

  it.each(productSlugs)("renders %s without reading client messages", async (slug) => {
    await Image({ params: Promise.resolve({ lang: "en", slug }) });

    expect(createImage).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "feature", eyebrow: expect.stringMatching(/\S/) }),
    );
  });

  it("uses the product name as the eyebrow", async () => {
    await Image({ params: Promise.resolve({ lang: "en", slug: "agents-automation" }) });

    expect(createImage).toHaveBeenCalledWith(
      expect.objectContaining({ eyebrow: "Agent Automation" }),
    );
  });
});
