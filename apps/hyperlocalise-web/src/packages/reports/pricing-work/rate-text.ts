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

import { ratePerBasis } from "@/packages/reports/showing-figures/report-format";

import type { CostEstimateRow } from "./cost-estimate";
import { rateTextMessages as messages } from "./rate-text.messages";

/** A row's rate, with the unit it is charged per: "$0.04 / character". */
export function rateText(
  intl: IntlShape,
  row: Pick<CostEstimateRow, "pricing" | "rate" | "basis">,
) {
  if (row.pricing === "fixed") return intl.formatMessage(messages.fixedFee);
  if (row.pricing === "none" || !row.rate || !row.basis) return intl.formatMessage(messages.noRate);
  return ratePerBasis(intl, row.rate, row.basis);
}
