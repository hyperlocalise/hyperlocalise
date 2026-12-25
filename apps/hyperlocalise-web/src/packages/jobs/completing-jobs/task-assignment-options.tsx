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
import {
  ArrowsClockwiseIcon,
  GaugeIcon,
  HandGrabbingIcon,
  ListNumbersIcon,
  MagicWandIcon,
  UserIcon,
} from "@phosphor-icons/react";
import type { IntlShape } from "react-intl";

import { taskAssignmentOptionsMessages as messages } from "./task-assignment-options.messages";

/** How a task is given out, for an `OptionSelect`. `description` says what the choice does. */
export function taskAssignmentModeOptions(intl: IntlShape) {
  return {
    direct: {
      value: "direct",
      label: intl.formatMessage(messages.modeDirect),
      icon: <UserIcon aria-hidden className="size-4" />,
    },
    claim: {
      value: "claim",
      label: intl.formatMessage(messages.modeClaim),
      description: intl.formatMessage(messages.modeClaimHint),
      icon: <HandGrabbingIcon aria-hidden className="size-4" />,
    },
    auto: {
      value: "auto",
      label: intl.formatMessage(messages.modeAuto),
      description: intl.formatMessage(messages.modeAutoHint),
      icon: <MagicWandIcon aria-hidden className="size-4" />,
    },
  } as const;
}

/** How Hyperlocalise picks someone for a task that it assigns, for an `OptionSelect`. */
export function taskAutoStrategyOptions(intl: IntlShape) {
  return [
    {
      value: "least_busy",
      label: intl.formatMessage(messages.strategyLeastBusy),
      description: intl.formatMessage(messages.strategyLeastBusyHint),
      icon: <GaugeIcon aria-hidden className="size-4" />,
    },
    {
      value: "round_robin",
      label: intl.formatMessage(messages.strategyRoundRobin),
      description: intl.formatMessage(messages.strategyRoundRobinHint),
      icon: <ArrowsClockwiseIcon aria-hidden className="size-4" />,
    },
    {
      value: "first",
      label: intl.formatMessage(messages.strategyFirst),
      description: intl.formatMessage(messages.strategyFirstHint),
      icon: <ListNumbersIcon aria-hidden className="size-4" />,
    },
  ] as const;
}
