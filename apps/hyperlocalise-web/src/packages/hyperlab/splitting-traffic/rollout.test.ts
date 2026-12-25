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
import { expect, test } from "vite-plus/test";

import { equalVariantRollouts, percentToRollout, rolloutToPercent } from "./rollout";

test("converts rollout scale to percent", () => {
  expect(rolloutToPercent(5000)).toBe(50);
  expect(percentToRollout(25)).toBe(2500);
  expect(percentToRollout(100)).toBe(10000);
});

test("splits traffic evenly across versions", () => {
  expect(equalVariantRollouts(2)).toEqual([5000, 5000]);
  expect(equalVariantRollouts(3)).toEqual([3333, 3333, 3334]);
});
