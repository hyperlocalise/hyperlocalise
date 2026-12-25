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
/** A share of traffic is saved in hundredths of a percent: 10,000 is everyone. */
export const FULL_ROLLOUT = 10_000;

export function equalVariantRollouts(count: number): number[] {
  if (count <= 0) {
    return [];
  }
  const base = Math.floor(10000 / count);
  const remainder = 10000 % count;
  return Array.from({ length: count }, (_, index) =>
    index === count - 1 ? base + remainder : base,
  );
}

export function rolloutToPercent(value: number): number {
  return Math.round((value / 100) * 100) / 100;
}

export function percentToRollout(value: number): number {
  const clamped = Math.min(Math.max(value, 0), 100);
  return Math.round(clamped * 100);
}
