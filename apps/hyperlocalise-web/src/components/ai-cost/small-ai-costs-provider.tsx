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

import { SmallAiCostsContext } from "@/packages/ai/pricing-small-actions/small-ai-costs";

import { useAiActionCostIn } from "./use-ai-action-cost";

/** Loads what the small AI actions of an editor cost, for people who can use them. */
export function SmallAiCostsProvider({
  organizationSlug,
  enabled,
  locale,
  children,
}: {
  organizationSlug: string;
  enabled: boolean;
  /** The language the actions write. */
  locale: string;
  children: ReactNode;
}) {
  const suggestion = useAiActionCostIn(organizationSlug, "suggestion", { enabled, locale });
  const passage = useAiActionCostIn(organizationSlug, "passage", { enabled, locale });
  const context = useAiActionCostIn(organizationSlug, "context", { enabled });
  const dictation = useAiActionCostIn(organizationSlug, "dictation", { enabled });
  return (
    <SmallAiCostsContext value={{ suggestion, passage, context, dictation }}>
      {children}
    </SmallAiCostsContext>
  );
}
