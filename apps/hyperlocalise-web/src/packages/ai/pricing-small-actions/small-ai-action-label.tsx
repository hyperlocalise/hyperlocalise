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
import type { ReactNode } from "react";

import { aiCostHint, isOutOfCredit, NoAiCredit, type AiCost } from "@/components/ui/ai-cost";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

/** The name of a small AI action in a menu, with what it costs, or why it is off, under it. */
export function SmallAiActionLabel({
  cost,
  children,
}: {
  cost: AiCost | null;
  children: ReactNode;
}) {
  return (
    <Rows spacing="0.25u">
      <Text tagName="span" size="inherit">
        {children}
      </Text>
      <Text tagName="span" size="xsmall" tone="subtle">
        {isOutOfCredit(cost) ? <NoAiCredit cost={cost} link={false} /> : aiCostHint(cost)}
      </Text>
    </Rows>
  );
}
