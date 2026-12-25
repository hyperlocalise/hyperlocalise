"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { useEffect, type ComponentProps, type ReactNode } from "react";

import { UpgradePlanButton } from "@/components/billing/upgrade-plan-button";
import { useAttemptOnString } from "@/components/content-editor/failures/use-attempt-on-string";
import { useAiFeaturesUpgradeHref } from "@/lib/billing/ai-features-upgrade-href";
import {
  ContentEditorDifferentTranslationsCell,
  ContentEditorGroupVariantList,
  ContentEditorGroupVariantsLoadFailed,
  ContentEditorGroupVariantsSkeleton,
  type ContentEditorGroupVariantsAi,
} from "@/packages/content-editor/translating-identical-strings/different-translations";
import { ContentEditorTargetEditor } from "@/packages/content-editor/writing-translations/translation-field";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { useWordCompletionSource } from "../editor/word-completion/use-word-completion-source";
import { useOptionalCatWorkspace } from "../workspace/content-editor-workspace-context";
import { useContentEditorGrouping } from "./content-editor-grouping-context";
import {
  useContentEditorGroupVariants,
  useHasGroupTranslationVariants,
} from "./use-content-editor-group-variants";

/**
 * Shows one target input per distinct translation when the identical strings behind a
 * grouped row disagree. Otherwise renders `children`, the layout's normal target input,
 * which saves to every occurrence.
 */
export function ContentEditorGroupVariantsGate({
  segment,
  locale,
  ai,
  actions,
  compact = false,
  children,
  className,
}: {
  segment: ContentEditorSegment;
  locale: string;
  ai?: ContentEditorGroupVariantsAi;
  /** Row-level controls (e.g. the string menu) shown at the end of the variants header. */
  actions?: ReactNode;
  /** Dense layout for Compact rows: the header sits on the row's first line. */
  compact?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const divergent = useHasGroupTranslationVariants(segment, locale);
  if (!divergent) return children;
  return (
    <GroupVariantsContent
      segment={segment}
      locale={locale}
      ai={ai}
      actions={actions}
      compact={compact}
      className={className}
    >
      {children}
    </GroupVariantsContent>
  );
}

/** The translations of a merged row in the table of all languages, opened from its cell. */
export function ContentEditorGroupVariantsCell({
  segment,
  locale,
  ...cell
}: {
  segment: ContentEditorSegment;
  locale: string;
} & Omit<ComponentProps<typeof ContentEditorDifferentTranslationsCell>, "children">) {
  return (
    <ContentEditorDifferentTranslationsCell {...cell}>
      <GroupVariantsContent segment={segment} locale={locale}>
        {null}
      </GroupVariantsContent>
    </ContentEditorDifferentTranslationsCell>
  );
}

function GroupVariantsContent({
  segment,
  locale,
  ai,
  actions,
  compact = false,
  className,
  children,
}: {
  segment: ContentEditorSegment;
  locale: string;
  ai?: ContentEditorGroupVariantsAi;
  actions?: ReactNode;
  compact?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const workspace = useOptionalCatWorkspace();
  const variants = useContentEditorGroupVariants({ segment, locale });
  const hideSingleTarget =
    variants.isPending || variants.isError || (variants.data?.length ?? 0) > 1;

  useEffect(() => {
    if (!workspace) return;
    return () => {
      workspace.groupVariants.dropHeld(segment.id, locale);
    };
  }, [workspace, segment.id, locale]);

  useEffect(() => {
    if (!workspace) return;
    if (hideSingleTarget) {
      return workspace.groupVariants.expect(segment.id, locale);
    }
    const held = workspace.groupVariants.takeHeldText(segment.id, locale);
    if (held) workspace.setTargetText(segment.id, held);
  }, [workspace, hideSingleTarget, segment.id, locale]);

  if (variants.isPending) {
    return <ContentEditorGroupVariantsSkeleton compact={compact} className={className} />;
  }
  if (variants.isError) {
    return (
      <ContentEditorGroupVariantsLoadFailed
        onRetry={() => void variants.refetch()}
        className={className}
      />
    );
  }
  // The queue summary can be stale after another save; trust the fresh variant list.
  if (variants.data.length <= 1) return children;
  return (
    <ContentEditorWorkspaceGroupVariantList
      key={`${segment.id}:${locale}`}
      className={className}
      segment={segment}
      locale={locale}
      variants={variants.data}
      ai={ai}
      actions={actions}
      compact={compact}
    />
  );
}

/** Gives the list what the open file has: its drafts, its checks, and saving. */
function ContentEditorWorkspaceGroupVariantList(
  props: Pick<
    ComponentProps<typeof ContentEditorGroupVariantList>,
    "segment" | "locale" | "variants" | "ai" | "actions" | "compact" | "className"
  >,
) {
  const { segment, locale } = props;
  const workspace = useOptionalCatWorkspace();
  const grouping = useContentEditorGrouping();
  const attemptOnString = useAttemptOnString();
  const upgradeHref = useAiFeaturesUpgradeHref();
  return (
    <ContentEditorGroupVariantList
      {...props}
      projectId={grouping?.projectId}
      canEdit={Boolean(grouping?.canEdit)}
      canApprove={grouping?.canApprove}
      saveVariant={grouping?.saveVariant}
      registry={workspace?.groupVariants}
      drafts={workspace?.multilingualDrafts}
      upgradeButton={
        upgradeHref ? (
          <UpgradePlanButton
            organizationSlug={upgradeHref.organizationSlug}
            variant="ghost"
            size="xs"
          />
        ) : undefined
      }
      attempt={(title, run) => attemptOnString(segment.id, title, run)}
      renderTranslationField={(field) => (
        <GroupVariantField {...field} segment={segment} locale={locale} />
      )}
    />
  );
}

/** A translation field that completes words from the project's translations. */
function GroupVariantField({
  segment,
  locale,
  ...field
}: ComponentProps<typeof ContentEditorTargetEditor> & {
  segment: ContentEditorSegment;
  locale: string;
}) {
  const grouping = useContentEditorGrouping();
  const completion = useWordCompletionSource({
    segmentId: segment.id,
    targetLocale: locale,
    queueLocale: segment.targetLocale,
    organizationSlug: grouping?.organizationSlug,
    projectId: grouping?.projectId,
  });
  return <ContentEditorTargetEditor {...field} locale={locale} completion={completion} />;
}
