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

/**
 * How close a translation memory match is to the source text, the closest first. "unavailable" is
 * work whose match was never looked up, which is paid as new.
 */
export const MATCH_BUCKETS = [
  "repetition",
  "101",
  "100",
  "95-99",
  "85-94",
  "75-84",
  "50-74",
  "new",
  "unavailable",
] as const;
export type MatchBucket = (typeof MATCH_BUCKETS)[number];

/** Units of work by match band. */
export type BandCounts = Partial<Record<MatchBucket, number>>;

/**
 * A post-edit band: how close a person's text is to the text they were given, banded as memory
 * matches are; "" is work with no given text to compare (written from scratch, or unknown).
 */
export type PostEditBucket = Exclude<MatchBucket, "repetition" | "101" | "unavailable"> | "";
export type PostEditBands = Partial<Record<PostEditBucket, number>>;
