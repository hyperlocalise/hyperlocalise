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
import {
  createMarketingOgImage,
  marketingOgImageContentType,
  marketingOgImageSize,
} from "@/lib/og/create-marketing-og-image";

/*
 * The share image of the documentation site, which `docs/docs.json` names. It is under `/images`
 * because `proxy.ts` leaves those paths alone, and outside route groups because Next.js adds a
 * generated code to the address of an image inside one.
 */
export const alt = "Hyperlocalise Docs";
export const size = marketingOgImageSize;
export const contentType = marketingOgImageContentType;

export default function Image() {
  return createMarketingOgImage({
    variant: "hero",
    mesh: "seafoam",
    illustration: "editor",
    heading: "Hyperlocalise Docs",
    highlight: "Docs",
    description: "Guides for the platform, desktop app, CLI, API and skills.",
  });
}
