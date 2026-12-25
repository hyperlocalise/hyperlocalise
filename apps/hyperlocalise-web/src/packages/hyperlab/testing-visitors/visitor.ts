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
/** Who to check: an id, details that audiences ask about, and the app's language. */
export type HyperlabTestVisitor = {
  targetingKey: string;
  attributes: Record<string, string>;
  locale?: string;
};

export type HyperlabVisitorResult = {
  outcome: "matched" | "outside_audience" | "outside_traffic";
  delivery: "draft" | "archived" | "scheduled" | "running" | "ended";
  variant: { id: string; key: string } | null;
  flags: {
    key: string;
    enabled: boolean;
    value: unknown;
    answeredBy: { id: string; name: string } | null;
  }[];
  pack: {
    status: "served" | "locale_missing" | "unpublished" | "revoked" | "flag_off";
    distributionId: string;
    name: string;
    hash: string;
    baseUrl: string | null;
    format: string;
    sequence: number | null;
    locale: string | null;
    locales: string[];
  } | null;
};
