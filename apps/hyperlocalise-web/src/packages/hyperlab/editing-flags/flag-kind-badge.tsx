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
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";

import type { HyperlabFlag } from "./flag";
import { flagKindBadgeMessages as messages } from "./flag-kind-badge.messages";

export const FLAG_KIND_MESSAGES = {
  experiment: messages.kindExperiment,
  config: messages.kindConfig,
} as const satisfies Record<HyperlabFlag["kind"], MessageDescriptor>;

/** Whether experiments turn a flag on, or it is always on with one value. */
export function FlagKindBadge({ kind }: { kind: HyperlabFlag["kind"] }) {
  return (
    <Badge variant="outline">
      <FormattedMessage {...FLAG_KIND_MESSAGES[kind]} />
    </Badge>
  );
}
