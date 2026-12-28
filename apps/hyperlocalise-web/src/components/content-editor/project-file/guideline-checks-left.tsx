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

import { usePlanLimit } from "@/components/billing/use-plan-limits";
import { isPlanLimitReached, PlanLimitSentence } from "@/components/ui/plan-limit";
import { contentEditorGuidelineCheckMessages } from "@/packages/content-editor/showing-checks/guideline-checks.messages";

/** Why a string wasn't checked against the guidelines, and when there are checks again. */
export function GuidelineChecksLeft({ organizationSlug }: { organizationSlug: string }) {
  const planLimit = usePlanLimit(organizationSlug, "guideline_checks");
  return planLimit && isPlanLimitReached(planLimit.limit) ? (
    <PlanLimitSentence {...planLimit} />
  ) : (
    <FormattedMessage {...contentEditorGuidelineCheckMessages.limitReached} />
  );
}
