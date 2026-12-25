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
import { observer } from "mobx-react-lite";
import type { ComponentProps } from "react";

import { UpgradePlanButton } from "@/components/billing/upgrade-plan-button";
import { ContentEditorTranslationChangesSection } from "@/components/content-editor/changes/content-editor-translation-changes-section";
import { useWordCompletionSource } from "@/components/content-editor/editor/word-completion/use-word-completion-source";
import { ContentEditorGroupVariantsGate } from "@/components/content-editor/groups/content-editor-workspace-group-variants";
import { useHasGroupTranslationVariants } from "@/components/content-editor/groups/use-content-editor-group-variants";
import { ContentEditorWorkspaceSegmentActionsMenu } from "@/components/content-editor/segment/content-editor-workspace-segment-actions-menu";
import { useContentEditorSegmentEditSelection } from "@/components/content-editor/segment/use-segment-edit-selection";
import { useTranslationsToCompare } from "@/components/content-editor/segment/use-translations-to-compare";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { useAiFeaturesUpgradeHref } from "@/lib/billing/ai-features-upgrade-href";
import {
  ContentEditorSideBySideRow,
  type ContentEditorSideBySideRowNeeds,
} from "@/packages/content-editor/editing-side-by-side/string-row";

/** A row of the open file, with its versions, identical strings and words to complete. */
export const ContentEditorWorkspaceSideBySideRow = observer(
  function ContentEditorWorkspaceSideBySideRow(
    props: Omit<
      ComponentProps<typeof ContentEditorSideBySideRow>,
      keyof ContentEditorSideBySideRowNeeds
    >,
  ) {
    const { segment } = props;
    const { id: segmentId, targetLocale } = segment;
    const workspace = useOptionalCatWorkspace();
    const upgradeHref = useAiFeaturesUpgradeHref();
    return (
      <ContentEditorSideBySideRow
        {...props}
        translationsToCompare={useTranslationsToCompare(segment)}
        completion={useWordCompletionSource({ segmentId, targetLocale })}
        upgradeButton={
          upgradeHref ? (
            <UpgradePlanButton
              organizationSlug={upgradeHref.organizationSlug}
              variant="ghost"
              size="xs"
            />
          ) : undefined
        }
        hasTranslationVariants={useHasGroupTranslationVariants(segment, targetLocale)}
        renderTranslationVariants={(variants) => (
          <ContentEditorGroupVariantsGate segment={segment} locale={targetLocale} {...variants} />
        )}
        translationChanges={<ContentEditorTranslationChangesSection segment={segment} />}
        renderActionsMenu={(menu) => <ContentEditorWorkspaceSegmentActionsMenu {...menu} />}
        onOpenChecks={() => workspace?.ui.openDetailsTab("qa")}
        onSelectString={useContentEditorSegmentEditSelection()}
      />
    );
  },
);
