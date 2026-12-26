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
import type { ResponsiveGridColumns } from "@/components/ui/layout/grid";

/** One column on a phone, and at most four beside each other. More markets go on the next line. */
export const MARKET_COLUMNS: ResponsiveGridColumns = { base: 1, small: 2, large: 3, extraLarge: 4 };
