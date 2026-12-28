"use client";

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

import { seriesColor } from "@/components/ui/chart-color";
import { SplitBar, type SplitBarPart } from "@/components/ui/split-bar";

import { allocationBarMessages as messages } from "./allocation-bar.messages";
import { FULL_ROLLOUT, rolloutToPercent } from "./rollout";

/** Who gets what, as a share of the audience: each version's part, then everyone left out. */
export function HyperlabAllocationBar({
  rolloutPercentage,
  variants,
}: {
  rolloutPercentage: number;
  variants: readonly { key: string; isControl: boolean; rolloutPercentage: number }[];
}) {
  const intl = useIntl();
  const percent = (share: number) =>
    intl.formatMessage(messages.percent, { value: rolloutToPercent(share) });
  const tried = variants.filter((variant) => !variant.isControl);
  const parts: SplitBarPart[] = variants.map((variant) => {
    const share = (variant.rolloutPercentage * rolloutPercentage) / FULL_ROLLOUT;
    return {
      key: variant.key,
      label: variant.key,
      value: share,
      valueLabel: percent(share),
      // Grey is what the versions being tried are compared with.
      color: variant.isControl ? "grey" : seriesColor(tried.indexOf(variant)),
    };
  });
  const outside = FULL_ROLLOUT - parts.reduce((sum, part) => sum + part.value, 0);
  if (outside > 0) {
    parts.push({
      key: "\u0000outside",
      label: intl.formatMessage(messages.notOnTraffic),
      value: outside,
      valueLabel: percent(outside),
      color: "empty",
    });
  }
  return <SplitBar label={intl.formatMessage(messages.allocationLabel)} parts={parts} />;
}
