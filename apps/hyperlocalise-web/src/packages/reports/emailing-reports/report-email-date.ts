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

import { displayTimeZone } from "@/lib/time-zone/calendar-day";

import type { ReportEmail } from "./report-email";

/** When the next email of a schedule comes, in the person's own time. */
export function nextDate(intl: IntlShape, email: Pick<ReportEmail, "nextRunAt">) {
  return intl.formatDate(email.nextRunAt, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: displayTimeZone(intl),
  });
}
