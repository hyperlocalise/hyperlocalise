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

import type { IntlShape } from "react-intl";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

/** A personal key for the API and the command line. */
export type ApiKey = {
  id: string;
  name: string;
  keyPrefix: string;
  permissions: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  owner?: {
    userId: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
  } | null;
};

export function formatKeyDate(
  intl: Pick<IntlShape, "formatDate">,
  date: string | null,
  neverUsedLabel: string,
) {
  if (!date) {
    return neverUsedLabel;
  }

  return formatFullDay(date, intl);
}
