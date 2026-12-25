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

import { createReportsSettings } from "./report-settings.fixture";
import { DEFAULT_REPORTS_STATE } from "./reports-url-state";
import { chosenRateCard } from "./use-reports-filters";

describe("chosenRateCard", () => {
  it("falls back to the first rate card when the URL names one that no longer exists", () => {
    const settings = createReportsSettings();
    expect(chosenRateCard({ ...DEFAULT_REPORTS_STATE, rateCard: "Agency B" }, settings)).toBe(
      "Agency B",
    );
    expect(chosenRateCard({ ...DEFAULT_REPORTS_STATE, rateCard: "Gone" }, settings)).toBe(
      "Standard 2026",
    );
    expect(
      chosenRateCard(DEFAULT_REPORTS_STATE, createReportsSettings({ rateCardNames: [] })),
    ).toBeNull();
  });
});
