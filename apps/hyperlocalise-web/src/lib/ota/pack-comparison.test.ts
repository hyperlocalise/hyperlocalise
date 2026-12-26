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

import { compareOtaPacks } from "./pack-comparison";
import { loadOtaReviewBaseline } from "./release-review";

vi.mock("./release-review", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./release-review")>()),
  loadOtaReviewBaseline: vi.fn(),
}));

function pack(files: Record<string, Record<string, string>>) {
  return {
    releaseId: "release",
    sequence: 1,
    manifest: { format: "json", languages: ["fr-FR"], files: Object.keys(files) },
    contents: {
      "fr-FR": Object.fromEntries(
        Object.entries(files).map(([path, strings]) => [path, JSON.stringify(strings)]),
      ),
    },
  } as unknown as Awaited<ReturnType<typeof loadOtaReviewBaseline>>;
}

describe("compareOtaPacks", () => {
  beforeEach(() => {
    vi.mocked(loadOtaReviewBaseline).mockReset();
  });

  it("compares the same key in two files separately", async () => {
    vi.mocked(loadOtaReviewBaseline)
      .mockResolvedValueOnce(
        pack({ "checkout.json": { title: "Payer" }, "account.json": { title: "Compte" } }),
      )
      .mockResolvedValueOnce(
        pack({ "checkout.json": { title: "Régler" }, "account.json": { title: "Compte" } }),
      );
    expect(await compareOtaPacks("a", "b")).toMatchObject({
      locales: [{ locale: "fr-FR", differences: 1 }],
      differences: [
        { locale: "fr-FR", file: "checkout.json", key: "title", base: "Payer", other: "Régler" },
      ],
    });
  });
});
