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
import { useIntl } from "react-intl";

import { Estimate } from "@/components/ui/estimate";
import { NoValue } from "@/components/ui/no-value";

import { formatUsd } from "./report-format";

/** An amount from the API, or the sign for no value when there is none. */
export function UsdAmount({ value }: { value: string | null }) {
  const intl = useIntl();
  return value === null ? <NoValue /> : formatUsd(intl, value);
}

/**
 * An amount that isn't spent yet, or a total that includes one, with the sign for an estimate. It
 * keeps its cents, because it has to match the quote.
 */
export function EstimatedUsd({ value }: { value: string | null }) {
  return value === null ? (
    <NoValue />
  ) : (
    <Estimate
      value={Number(value)}
      precision="exact"
      format={{ style: "currency", currency: "USD" }}
    />
  );
}
