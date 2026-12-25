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

import { crowdinTmsProvider } from "./crowdin-provider";

describe("loadCrowdinCatVisualContext", () => {
  it("maps tagged screenshots for the selected string", async () => {
    const client = {
      listScreenshots: async () => [
        {
          id: 12,
          webUrl: "https://example.com/screen.jpg",
          name: "Checkout",
          size: { width: 200, height: 400 },
          tags: [
            {
              id: 1,
              screenshotId: 12,
              stringId: 99,
              position: { x: 20, y: 40, width: 50, height: 20 },
            },
            {
              id: 2,
              screenshotId: 12,
              stringId: 100,
              position: { x: 0, y: 0, width: 10, height: 10 },
            },
          ],
        },
      ],
    };

    const visualContext = await crowdinTmsProvider.loadCatVisualContext({
      client: client as never,
      externalProjectId: "7",
      externalStringId: "99",
    });

    expect(visualContext.screenshots).toEqual([
      {
        id: "12",
        name: "Checkout",
        imageUrl: "https://example.com/screen.jpg",
        width: 200,
        height: 400,
        markers: [
          {
            left: 10,
            top: 10,
            width: 25,
            height: 5,
          },
        ],
      },
    ]);
  });
});
