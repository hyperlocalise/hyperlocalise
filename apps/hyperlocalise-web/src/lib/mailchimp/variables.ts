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

import { createStandaloneTagProtector } from "@/lib/marketing-emails/standalone-tags";

/** Finds a merge tag in a string. Imported files have it as a custom placeholder. */
export const MAILCHIMP_MERGE_TAG_PATTERN = String.raw`\*\|[^|]+\|\*`;

export const { protect: protectMailchimpMergeTags, restore: restoreMailchimpMergeTags } =
  createStandaloneTagProtector({ pattern: MAILCHIMP_MERGE_TAG_PATTERN, marker: "HL_MC_VAR" });
