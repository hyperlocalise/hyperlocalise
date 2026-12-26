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

/** Finds a Handlebars tag in a string. Imported files have it as a custom placeholder. */
export const ITERABLE_HANDLEBARS_PATTERN = String.raw`\{\{\{[^{}]+\}\}\}|\{\{[^{}]+\}\}`;

export const { protect: protectIterableHandlebars, restore: restoreIterableHandlebars } =
  createStandaloneTagProtector({
    pattern: ITERABLE_HANDLEBARS_PATTERN,
    marker: "HL_ITERABLE_HANDLEBARS",
  });
