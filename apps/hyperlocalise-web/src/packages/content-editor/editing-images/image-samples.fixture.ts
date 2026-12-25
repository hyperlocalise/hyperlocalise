"use client";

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
import type { ImageTextLayers } from "@/lib/projects/files/image-text-layers";

export const sampleImageText: ImageTextLayers = {
  version: 1,
  sourceHash: "sample",
  revision: "00000000-0000-4000-8000-000000000001",
  extractedAt: "2026-12-01T00:00:00.000Z",
  regions: [
    {
      id: "headline",
      text: "Ship in every language",
      bounds: { x: 0.07, y: 0.32, width: 0.7, height: 0.13 },
      translations: { de: { text: "In jeder Sprache liefern", instructions: "" } },
    },
    {
      id: "button",
      text: "Start now",
      bounds: { x: 0.08, y: 0.63, width: 0.28, height: 0.14 },
      translations: {},
    },
  ],
};
