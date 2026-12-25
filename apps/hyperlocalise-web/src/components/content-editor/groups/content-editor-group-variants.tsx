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
import { useAttemptOnString } from "@/components/content-editor/failures/use-attempt-on-string";
import { contentEditorFailuresMessages as failureMessages } from "@/packages/content-editor/showing-failures/failures.messages";
import { Rows } from "@/components/ui/layout/rows";
import { Column } from "@/components/ui/layout/column";
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  CheckIcon,
  CopyIcon,
  EraserIcon,
  InfoIcon,
  LockSimpleIcon,
} from "@phosphor-icons/react";
import { isComposing } from "@ui-sdk/core";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { observer } from "mobx-react-lite";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { UpgradePlanButton } from "@/components/billing/upgrade-plan-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsMac } from "@/hooks/use-is-mac";
import { useAiFeaturesUpgradeHref } from "@/lib/billing/ai-features-upgrade-href";
import type { CatGroupVariant } from "@/lib/go-svc/go-svc-cat-groups.types";
import { cn } from "@/lib/primitives/cn";
import { ContentEditorPresenceField } from "@/packages/content-editor/working-together/presence-field";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { suggestionsMessages } from "@/packages/content-editor/suggesting-translations/suggestions.messages";
import type {
  ContentEditorSegment,
  ContentEditorSegmentIntelligence,
} from "@/packages/strings/describing-strings/string-types";

import { ContentEditorEditorShortcutKbd } from "@/packages/content-editor/using-shortcuts/shortcut-kbd";
import { ContentEditorTargetEditor } from "@/packages/content-editor/writing-translations/translation-field";
import { useWordCompletionSource } from "../editor/word-completion/use-word-completion-source";
import { MultilingualDrafts } from "../multilingual/store/content-editor-multilingual-drafts-store";
import { GenerateAiSuggestionButton } from "@/packages/content-editor/suggesting-translations/row-ai-suggestion";
import { ContentEditorSideBySideInlineQa } from "@/packages/content-editor/showing-checks/row-checks";
import {
  qaHighlightTokens,
  replacesQaTermAsWholeWord,
} from "@/packages/content-editor/showing-checks/check-fixes";
import { useOptionalCatWorkspace } from "../workspace/content-editor-workspace-context";
import { useContentEditorGrouping } from "./content-editor-grouping-context";
import { groupMessages as m } from "./content-editor-groups.messages";
import { occurrenceBadgeMessages } from "@/packages/strings/describing-strings/occurrence-badge.messages";
import {
  ContentEditorGroupVariantsController,
  type ContentEditorGroupVariantsPorts,
} from "./store/content-editor-group-variants-controller";
import type { ContentEditorGroupVariant } from "./store/content-editor-group-variants-store";
import {
  useContentEditorGroupVariants,
  useHasGroupTranslationVariants,
} from "./use-content-editor-group-variants";

const VISIBLE_OCCURRENCE_KEYS = 3;
const SKELETON_VARIANT_COUNT = 2;

/** The row's AI recommendation; the source is identical, so one suggestion fits every translation. */
export type ContentEditorGroupVariantsAi = {
  intelligence: ContentEditorSegmentIntelligence;
  isLoading: boolean;
  error?: string;
  /** The suggestion was refused for used-up AI credit, so it is not offered again. */
  aiCreditExhausted?: boolean;
  onGenerateAiRecommendation?: () => void;
};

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

/**
 * Multilingual cells are one line tall, so a divergent cell shows a summary and opens its
 * translations in a popover while the cell is active.
 */
export function ContentEditorGroupVariantsCell({
  segment,
  locale,
  active,
  onActivate,
  onClose,
}: {
  segment: ContentEditorSegment;
  locale: string;
  active: boolean;
  onActivate: () => void;
  onClose: () => void;
}) {
  return (
    <Popover
      open={active}
      onOpenChange={(open) => {
        if (open) onActivate();
        else onClose();
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="compact"
            width="full"
            align="start"
            height="full"
            shape="square"
            weight="regular"
          />
        }
      >
        <ContentEditorDifferentTranslationsBadge />
      </PopoverTrigger>
      <PopoverContent align="start" width="2xl" overflow="auto">
        <GroupVariantsContent segment={segment} locale={locale}>
          {null}
        </GroupVariantsContent>
      </PopoverContent>
    </Popover>
  );
}

export function ContentEditorDifferentTranslationsBadge() {
  return (
    <Badge variant="warning" size="sm" weight="regular">
      <FormattedMessage {...m.differentTranslations} />
    </Badge>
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
    return <GroupVariantsSkeleton compact={compact} className={className} />;
  }
  if (variants.isError) {
    return (
      <div className={cn("flex flex-wrap items-center gap-2 text-sm", className)}>
        <Text tagName="span" tone="critical" size="inherit">
          <FormattedMessage {...m.loadFailed} />
        </Text>
        <Button type="button" variant="outline" size="sm" onClick={() => void variants.refetch()}>
          <FormattedMessage {...m.retry} />
        </Button>
      </div>
    );
  }
  // The queue summary can be stale after another save; trust the fresh variant list.
  if (variants.data.length <= 1) return children;
  return (
    <ContentEditorGroupVariantList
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

/** Mirrors the loaded list's structure so the row does not jump when variants arrive. */
function GroupVariantsSkeleton({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col", compact ? "gap-1.5" : "gap-2", className)} aria-busy>
      <div className={cn("flex items-center", compact ? "h-(--editor-line-height)" : "min-h-8")}>
        <Skeleton width={40} height={compact ? 3 : 4} />
      </div>
      <Box border="standard" borderRadius="medium">
        <Rows spacing="0" dividers>
          {Array.from({ length: SKELETON_VARIANT_COUNT }, (_, index) => (
            <div key={index} className={compact ? "space-y-1.5 px-2 py-1.5" : "space-y-2 p-2.5"}>
              <Skeleton height={4} width={28} />
              {compact ? null : <Skeleton height={3} width={44} />}
              <Skeleton shape="tile" width="full" height={compact ? 8 : 10} />
              <Skeleton width={40} height={compact ? 6 : 8} />
            </div>
          ))}
        </Rows>
      </Box>
    </div>
  );
}

/** Mount with a `key` per row and locale; the group model is bound to both. */
export const ContentEditorGroupVariantList = observer(function ContentEditorGroupVariantList({
  segment,
  locale,
  variants,
  ai,
  actions,
  compact = false,
  className,
}: {
  segment: ContentEditorSegment;
  locale: string;
  variants: CatGroupVariant[];
  ai?: ContentEditorGroupVariantsAi;
  actions?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  const intl = useIntl();
  const workspace = useOptionalCatWorkspace();
  const grouping = useContentEditorGrouping();
  const ports: ContentEditorGroupVariantsPorts = {
    canEdit: Boolean(grouping?.canEdit),
    canApprove: grouping?.canApprove,
    saveVariant: grouping?.saveVariant,
    saveFailedMessage: intl.formatMessage(m.saveFailed),
  };
  const [controller] = useState(
    () =>
      new ContentEditorGroupVariantsController({
        segment,
        locale,
        projectId: grouping?.projectId ?? "",
        variants,
        drafts: workspace?.multilingualDrafts ?? new MultilingualDrafts(),
        ports,
        services: () => workspace?.groupVariants.services ?? {},
      }),
  );
  const group = controller.store;

  useEffect(() => {
    controller.configure(ports);
  });
  useEffect(() => {
    controller.sync(variants);
    controller.attach();
    return () => controller.release();
  }, [controller, variants]);
  useEffect(() => workspace?.groupVariants.register(controller), [workspace, controller]);

  const hint = intl.formatMessage(m.variantsHint);

  return (
    <div className={cn("flex flex-col", compact ? "gap-1.5" : "gap-2", className)}>
      {/* Compact keeps the header one line tall so it lines up with the source and row marks. */}
      <div
        className={cn("flex items-center gap-1", compact ? "h-(--editor-line-height)" : "min-h-8")}
      >
        <p className={cn("font-medium", compact ? "text-xs" : "text-sm")}>
          <FormattedMessage {...m.variantsHeading} values={{ count: group.variants.length }} />
        </p>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="quiet"
                size="icon-xs"

                aria-label={hint}
              />
            }
          >
            <InfoIcon className="size-3.5" aria-hidden />
          </TooltipTrigger>
          <TooltipContent>{hint}</TooltipContent>
        </Tooltip>
        <div className={cn("ms-auto flex items-center gap-0.5", compact && "-my-1")}>
          {ai ? <GroupVariantsAiTrigger controller={controller} ai={ai} /> : null}
          {actions}
        </div>
      </div>
      {ai ? <GroupVariantsAiSuggestion controller={controller} ai={ai} /> : null}
      {group.applyError ? (
        <Text tone="critical" size="xsmall">
          {group.applyError}
        </Text>
      ) : null}
      <Box overflow="hidden" border="standard" borderRadius="medium" background="canvas">
        <Rows spacing="0" dividers>
          {group.variants.map((variant) => (
            <VariantEditor
              key={variant.id}
              controller={controller}
              variant={variant}
              compact={compact}
            />
          ))}
        </Rows>
      </Box>
    </div>
  );
});

/** Header control; matches the single-target sparkle so grouped rows don't reserve a card. */
const GroupVariantsAiTrigger = observer(function GroupVariantsAiTrigger({
  controller,
  ai,
}: {
  controller: ContentEditorGroupVariantsController;
  ai: ContentEditorGroupVariantsAi;
}) {
  const group = controller.store;
  const upgradeHref = useAiFeaturesUpgradeHref();
  if (upgradeHref) {
    return (
      <UpgradePlanButton
        organizationSlug={upgradeHref.organizationSlug}
        variant="ghost"
        size="xs"
      />
    );
  }
  const hasSuggestion = Boolean(ai.intelligence.aiSuggestion?.trim());
  if (hasSuggestion || ai.isLoading || ai.error || !group.canEdit) return null;
  if (!ai.onGenerateAiRecommendation) return null;
  return <GenerateAiSuggestionButton onClick={ai.onGenerateAiRecommendation} />;
});

const GroupVariantsAiSuggestion = observer(function GroupVariantsAiSuggestion({
  controller,
  ai,
}: {
  controller: ContentEditorGroupVariantsController;
  ai: ContentEditorGroupVariantsAi;
}) {
  const group = controller.store;
  const intl = useIntl();
  const upgradeHref = useAiFeaturesUpgradeHref();
  const suggestion = ai.intelligence.aiSuggestion?.trim() ?? "";
  if (upgradeHref || (!suggestion && !ai.isLoading && !ai.error)) return null;

  const hasEditableVariant = group.variants.some((variant) => variant.canEdit);
  const onRegenerate = group.canEdit ? ai.onGenerateAiRecommendation : undefined;
  const regenerateLabel = intl.formatMessage(suggestionsMessages.regenerate);

  return (
    <aside
      aria-label={intl.formatMessage(suggestionsMessages.aiRecommendation)}
      aria-busy={ai.isLoading}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-muted-faint px-2.5 py-1.5"
    >
      <Column minWidth="6rem" alignY="center">
        <Row spacing="1u" alignY="start">
          {ai.isLoading && !suggestion ? (
            <Box paddingTop="0.25u">
              <Spinner size="sm" />
            </Box>
          ) : (
            <UnicornIcon className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
          )}
          {ai.error ? (
            <Text size="xsmall" tone="critical" lineClamp={1}>
              {ai.error}
            </Text>
          ) : suggestion ? (
            <Text lineClamp={2} wrapStyle="pretty" size="xsmall">
              {suggestion}
            </Text>
          ) : (
            <Text tone="subtle" size="xsmall">
              <FormattedMessage {...suggestionsMessages.generatingAiSuggestion} />
            </Text>
          )}
        </Row>
      </Column>
      <Box pushToEnd display="flex" flexSize="fixed" alignY="center" spacing="0.25u">
        {suggestion && !ai.error && hasEditableVariant ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              pending={group.isApplyingToAll}
              disabled={ai.isLoading || !group.canApplyTextToAll}
              onClick={() => void controller.applyTextToAll(suggestion)}
            >
              <CheckIcon className="size-3" aria-hidden data-icon="inline-start" />
              <FormattedMessage {...m.applySuggestionToAll} />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={ai.isLoading || group.isApplyingToAll}
                  />
                }
              >
                <FormattedMessage {...m.useInVariant} />
                <CaretDownIcon className="size-3" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" width="md">
                <DropdownMenuGroup>
                  {group.variants.map((variant) => (
                    <DropdownMenuItem
                      key={variant.id}
                      disabled={!variant.canEdit || variant.pending}
                      onClick={() => group.useTextIn(variant.id, suggestion)}
                    >
                      <Text tagName="span" lineClamp={1} size="inherit">
                        <FormattedMessage
                          {...m.useInVariantItem}
                          values={{
                            text: variant.savedText || intl.formatMessage(m.untranslated),
                            count: variant.variant.occurrences.length,
                          }}
                        />
                      </Text>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        ) : null}
        {onRegenerate && (suggestion || ai.error) && !(ai.error && ai.aiCreditExhausted) ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={ai.isLoading}
                  onClick={onRegenerate}
                  aria-label={regenerateLabel}
                />
              }
            >
              {ai.isLoading ? (
                <Spinner size="xs" />
              ) : (
                <ArrowClockwiseIcon className="size-3.5" aria-hidden />
              )}
            </TooltipTrigger>
            <TooltipContent>{regenerateLabel}</TooltipContent>
          </Tooltip>
        ) : null}
      </Box>
      {group.isApplyingToAll &&
      !group.variants.some((variant) => variant.pendingAction === "all") ? (
        <OperationProgress
          layout="inline"
          label={
            <FormattedMessage {...m.applyingToAll} values={{ count: group.allUnlocked.length }} />
          }
        />
      ) : null}
    </aside>
  );
});

const VariantEditor = observer(function VariantEditor({
  controller,
  variant,
  compact,
}: {
  controller: ContentEditorGroupVariantsController;
  variant: ContentEditorGroupVariant;
  compact: boolean;
}) {
  const group = controller.store;
  const intl = useIntl();
  const isMac = useIsMac();
  const attemptOnString = useAttemptOnString();
  const { segment } = group;
  const { occurrences } = variant.variant;
  const unlockedCount = variant.unlocked.length;
  const hidden = occurrences.length - VISIBLE_OCCURRENCE_KEYS;
  const firstIssue = variant.isCheckingFormat ? undefined : variant.qaIssues[0];
  const text = variant.text;
  const grouping = useContentEditorGrouping();
  const completion = useWordCompletionSource({
    segmentId: segment.id,
    targetLocale: group.locale,
    queueLocale: segment.targetLocale,
    organizationSlug: grouping?.organizationSlug,
    projectId: grouping?.projectId,
  });
  const highlightTokens = useMemo(() => qaHighlightTokens(firstIssue, text), [firstIssue, text]);
  const showInlineQa = variant.isCheckingFormat || variant.qaIssues.length > 0;
  const occurrencesLabel = intl.formatMessage(occurrenceBadgeMessages.occurrences, {
    count: occurrences.length,
  });
  const lockedLabel = intl.formatMessage(m.locked);

  return (
    <div
      role="group"
      aria-label={occurrencesLabel}
      className={cn(
        "transition-colors",
        compact ? "space-y-1.5 px-2 py-1.5" : "space-y-2 p-2.5",
        group.focusedVariantId === variant.id && "bg-muted/40",
      )}
      onFocus={() => controller.focus(variant)}
      onKeyDown={(event) => {
        if (isComposing(event)) return;
        if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
        // Keeps the row-level ⌘↵ handler from approving the grouped row's single target.
        event.preventDefault();
        event.stopPropagation();
        void controller.approve(variant);
      }}
    >
      <div className="flex min-h-6 items-center gap-1.5 text-xs">
        <Box
          display="flex"
          minWidth="0"
          flexSize="grow"
          flexWrap="wrap"
          alignY="center"
          spacing="1u"
        >
          <Text tagName="span" weight="medium" size="inherit">
            {occurrencesLabel}
          </Text>
          {!variant.variant.text ? (
            <Badge variant="outline">
              <FormattedMessage {...m.untranslated} />
            </Badge>
          ) : variant.variant.isApproved ? (
            <Badge variant="secondary">
              <FormattedMessage {...m.approved} />
            </Badge>
          ) : null}
          {unlockedCount === 0 ? <Badge variant="warning">{lockedLabel}</Badge> : null}
        </Box>
        {variant.canEdit ? (
          <Box display="flex" flexSize="fixed" alignY="center">
            <VariantIconButton
              label={intl.formatMessage(contentEditorEditorPanelMessages.copySource)}
              disabled={variant.pending}
              onClick={() => variant.copySource()}
            >
              <CopyIcon className="size-3.5" aria-hidden />
            </VariantIconButton>
            <VariantIconButton
              label={intl.formatMessage(contentEditorEditorPanelMessages.clearTarget)}
              disabled={variant.pending || text.length === 0}
              onClick={() => variant.clear()}
            >
              <EraserIcon className="size-3.5" aria-hidden />
            </VariantIconButton>
          </Box>
        ) : null}
      </div>
      {compact ? (
        // One line of keys; hover lists every occurrence.
        <Tooltip>
          <TooltipTrigger render={<Text lineClamp={1} font="mono" size="xxsmall" tone="subtle" />}>
            {occurrences.map((occurrence) => occurrence.key).join(", ")}
          </TooltipTrigger>
          <TooltipContent>
            <Text size="inherit" preserveWhitespace>
              {occurrences
                .map((occurrence) => `${occurrence.key} ${occurrence.sourcePath}`)
                .join("\n")}
            </Text>
          </TooltipContent>
        </Tooltip>
      ) : (
        <List tone="subtle" size="xsmall" spacing="0.25u">
          {occurrences.slice(0, VISIBLE_OCCURRENCE_KEYS).map((occurrence) => (
            <Row
              tagName="li"
              key={occurrence.id}
              spacing="1u"
              alignY="center"
              width="auto"
              minWidth="0"
            >
              <Text tagName="span" lineClamp={1} font="mono" tone="subtle" size="inherit">
                {occurrence.key}
              </Text>
              <Text tagName="span" lineClamp={1} size="inherit">
                {occurrence.sourcePath}
              </Text>
              {occurrence.isLocked && unlockedCount > 0 ? (
                <LockSimpleIcon className="size-3 shrink-0" aria-label={lockedLabel} />
              ) : null}
            </Row>
          ))}
          {hidden > 0 ? (
            <Box tagName="li">
              <FormattedMessage {...m.moreOccurrences} values={{ count: hidden }} />
            </Box>
          ) : null}
        </List>
      )}
      <ContentEditorPresenceField
        segmentIds={occurrences.map((occurrence) => occurrence.id)}
        targetLocale={group.locale}
      >
        <ContentEditorTargetEditor
          sourceText={segment.sourceText}
          value={text}
          maxLength={variant.editorMaxLength}
          messageFormat={segment.messageFormat}
          placeholderPatterns={segment.placeholderPatterns}
          compact
          disabled={!variant.canEdit || variant.pending}
          ariaLabel={occurrencesLabel}
          highlightTokens={highlightTokens}
          highlightStatus={firstIssue?.status === "fail" ? "fail" : "warn"}
          highlightWholeTerm={replacesQaTermAsWholeWord(firstIssue)}
          completion={completion}
          onChange={(value) => variant.change(value)}
        />
      </ContentEditorPresenceField>
      {showInlineQa ? (
        <ContentEditorSideBySideInlineQa
          formatChecks={variant.formatChecks}
          isLoading={variant.isCheckingFormat}
          targetText={text}
          onFix={variant.canEdit && !variant.pending ? (value) => variant.change(value) : undefined}
          explainingCheckId={variant.explainingGuidelineCheckId}
          onExplain={(check) => {
            attemptOnString(segment.id, failureMessages.explain, () =>
              controller.explainGuideline(variant, check),
            );
          }}
        />
      ) : null}
      {variant.displayError ? (
        <Text tone="critical" size="xsmall">
          {variant.displayError}
        </Text>
      ) : null}
      {variant.canEdit ? (
        <div className={cn("flex flex-wrap items-center", compact ? "gap-1" : "gap-1.5")}>
          {variant.group.canApprove ? (
            <Button
              type="button"
              size={compact ? "xs" : "sm"}
              pending={variant.pendingAction === "approve"}
              disabled={!variant.canApprove}
              onClick={() => void controller.approve(variant)}
            >
              <FormattedMessage {...m.approve} />
              {compact ? null : (
                <ContentEditorEditorShortcutKbd shortcut="approve" isMac={isMac} tone="onPrimary" />
              )}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size={compact ? "xs" : "sm"}
            pending={variant.pendingAction === "save"}
            disabled={!variant.canSave}
            onClick={() => void controller.saveDraft(variant)}
          >
            <FormattedMessage {...m.saveDraft} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size={compact ? "xs" : "sm"}
            selfAlign="end"
            pending={variant.pendingAction === "all"}
            disabled={!variant.canApplyToAll}
            onClick={() => void controller.applyToAll(variant)}
          >
            <FormattedMessage {...m.applyToAll} />
          </Button>
        </div>
      ) : null}
      {variant.pendingAction === "all" ? (
        <OperationProgress
          layout="inline"
          label={
            <FormattedMessage {...m.applyingToAll} values={{ count: group.allUnlocked.length }} />
          }
        />
      ) : null}
    </div>
  );
});

function VariantIconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={disabled}
            onClick={onClick}
            aria-label={label}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
