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
import { FormattedMessage, useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { hyperlabExperimentMessages as messages } from "./hyperlab-experiment.messages";
import { rolloutToPercent } from "./hyperlab-schedule";

const FULL_ROLLOUT = 10_000;
/** The control stays neutral; the versions being tried share one hue at different strengths. */
const VARIANT_TINTS = ["bg-primary-solid", "bg-primary-solid/70", "bg-primary-solid/45"];

/** Who gets what, as a share of the audience: each version's part, then everyone left out. */
export function HyperlabAllocationBar({
  rolloutPercentage,
  variants,
}: {
  rolloutPercentage: number;
  variants: readonly { key: string; isControl: boolean; rolloutPercentage: number }[];
}) {
  const intl = useIntl();
  let tried = 0;
  const parts = variants.map((variant) => {
    const tint = variant.isControl
      ? "bg-foreground/60"
      : VARIANT_TINTS[Math.min(tried++, VARIANT_TINTS.length - 1)];
    return {
      key: variant.key,
      label: variant.key as string | null,
      tint,
      share: (variant.rolloutPercentage * rolloutPercentage) / FULL_ROLLOUT,
    };
  });
  const outside = FULL_ROLLOUT - parts.reduce((sum, part) => sum + part.share, 0);
  if (outside > 0) {
    parts.push({ key: "\u0000outside", label: null, tint: "bg-muted", share: outside });
  }

  return (
    <Rows spacing="1u">
      <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {parts.map((part) => (
          <span
            key={part.key}
            className={cn("h-full basis-0", part.tint)}
            style={{ flexGrow: part.share }}
          />
        ))}
      </div>
      <ul
        className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
        aria-label={intl.formatMessage(messages.allocationLabel)}
      >
        {parts.map((part) => (
          <Row tagName="li" key={part.key} spacing="0.75u" alignY="center" width="auto">
            <span className={cn("size-2 rounded-full", part.tint)} aria-hidden />
            <Text tagName="span" size="inherit">
              {part.label ?? <FormattedMessage {...messages.notOnTraffic} />}
            </Text>
            <Text tagName="span" numeric="tabular" size="inherit">
              <FormattedMessage
                {...messages.percent}
                values={{ value: rolloutToPercent(part.share) }}
              />
            </Text>
          </Row>
        ))}
      </ul>
    </Rows>
  );
}
