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
import { FormattedMessage } from "react-intl";

import { Badge } from "./badge";
import { matchScoreMessages as messages } from "./match-score.messages";
import type { SemanticIntent } from "./semantic-intent";

/** From this score up, a match needs only small changes. */
const HIGH_MATCH = 85;

function matchIntent(percent: number): SemanticIntent {
  if (percent >= 100) return "success";
  return percent >= HIGH_MATCH ? "warning" : "neutral";
}

/**
 * How close a translation memory match is: green for 100% and context matches (101%), amber from
 * 85%, grey below. Never red, because a low match is not a mistake.
 */
export function MatchScore({
  percent,
  size,
}: {
  percent: number;
  /** `xs` for a line of small text, such as a row of the editor. */
  size?: "default" | "xs";
}) {
  // Rounded down, so 99.6% doesn't look like an exact match.
  const matchPercent = Math.floor(percent);
  return (
    <Badge size={size} intent={matchIntent(matchPercent)} appearance="muted" numeric="tabular">
      <FormattedMessage {...messages.matchPercentShort} values={{ matchPercent }} />
    </Badge>
  );
}
