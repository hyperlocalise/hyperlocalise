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

import { AwayIcon, HasTimeIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";

import { availabilityLabel, mainAvailability, type AvailabilityPeriod } from "./availability";

/** Says beside a person's name when they are away or have time. Empty when they said neither. */
export function AvailabilityBadge({
  periods,
}: {
  /** The periods that last now or start soon, the earliest first. */
  periods: readonly Omit<AvailabilityPeriod, "id">[] | undefined;
}) {
  const intl = useIntl();
  const period = mainAvailability(periods);
  if (!period) return null;
  const isAway = period.kind === "away";
  return (
    <Badge intent={isAway ? "warning" : "success"} appearance="muted" size="sm">
      {isAway ? <AwayIcon aria-hidden /> : <HasTimeIcon aria-hidden />}
      {availabilityLabel(intl, period)}
    </Badge>
  );
}
