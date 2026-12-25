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
import type { ComponentProps } from "react";

import { UpgradePlanButton } from "@/components/billing/upgrade-plan-button";
import { useAiFeaturesUpgradeHref } from "@/lib/billing/ai-features-upgrade-href";
import { ContentEditorEditorAiRecommendation } from "@/packages/content-editor/suggesting-translations/ai-recommendation";
import { ContentEditorSideBySideAiSuggestion } from "@/packages/content-editor/suggesting-translations/row-ai-suggestion";

function useUpgradeButton(variant: "ghost" | "outline") {
  const upgradeHref = useAiFeaturesUpgradeHref();
  return upgradeHref ? (
    <UpgradePlanButton
      organizationSlug={upgradeHref.organizationSlug}
      variant={variant}
      size="xs"
    />
  ) : undefined;
}

/** The AI suggestion of a panel, or the way to upgrade where the workspace's plan has no AI. */
export function ContentEditorWorkspaceAiRecommendation(
  props: Omit<ComponentProps<typeof ContentEditorEditorAiRecommendation>, "upgradeButton">,
) {
  return (
    <ContentEditorEditorAiRecommendation {...props} upgradeButton={useUpgradeButton("outline")} />
  );
}

/** The AI suggestion of a row, or the way to upgrade where the workspace's plan has no AI. */
export function ContentEditorWorkspaceRowAiSuggestion(
  props: Omit<ComponentProps<typeof ContentEditorSideBySideAiSuggestion>, "upgradeButton">,
) {
  return (
    <ContentEditorSideBySideAiSuggestion {...props} upgradeButton={useUpgradeButton("ghost")} />
  );
}
