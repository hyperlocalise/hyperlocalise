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
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type { HyperlabUsage } from "@/packages/hyperlab/tracking-usage/usage";

/** `usage` is missing only from an API older than this page. */
export type HyperlabAudienceListItem = HyperlabAudience & { usage?: HyperlabUsage };

export type HyperlabFlagListItem = HyperlabFlag & {
  usage?: HyperlabUsage;
  /** The start of an always-on setting's JSON value. */
  configPreview?: string | null;
};
