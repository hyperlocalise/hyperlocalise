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
import { createContext, use } from "react";

import type { AiCost } from "@/components/ui/ai-cost";

/** AI work so small that its price is a hint: a suggestion, a passage, a lookup in code, a dictation. */
export type SmallAiAction = "suggestion" | "passage" | "context" | "dictation";

/** What each small action costs here. The app fills it in around the screens that have them. */
export const SmallAiCostsContext = createContext<Partial<Record<SmallAiAction, AiCost | null>>>({});

/** What the action costs, for `aiCostHint` and `NoAiCredit`. Null where nobody said. */
export function useSmallAiCost(action: SmallAiAction): AiCost | null {
  return use(SmallAiCostsContext)[action] ?? null;
}
