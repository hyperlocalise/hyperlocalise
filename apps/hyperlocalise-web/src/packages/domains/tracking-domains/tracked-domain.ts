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
export type DomainStatus = "verified" | "pending_verification";

/** A domain as its row in the list shows it. */
export type TrackedDomain = {
  id: string;
  domainKey: string;
  status: DomainStatus;
  /** The countries and languages it is researched in. */
  locales: readonly { id: string; label: string; locale: string }[];
  /** The score of its localisation audit, when it had one. */
  score: number | null;
};
