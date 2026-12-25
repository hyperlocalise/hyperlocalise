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
import {
  ContentEditorPluralSuggestionCoverage,
  type ContentEditorPluralSuggestionTarget,
} from "@/components/content-editor/editor/content-editor-plural-suggestion-coverage";
import { ArrowClockwiseIcon, CheckIcon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { UpgradePlanButton } from "@/components/billing/upgrade-plan-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";

import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorSegmentIntelligence } from "@/packages/strings/describing-strings/string-types";
import { useAiFeaturesUpgradeHref } from "@/lib/billing/ai-features-upgrade-href";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

export function ContentEditorEditorAiRecommendation({
  intelligence,
  isLoading,
  error,
  aiCreditExhausted = false,
  onUseAiSuggestion,
  onGenerateAiRecommendation,
  useActions,
  className,
  pluralTarget,
}: {
  /** The plural the suggestion is for, to say which forms it fills. */
  pluralTarget?: ContentEditorPluralSuggestionTarget;
  intelligence: ContentEditorSegmentIntelligence;
  isLoading: boolean;
  error?: string;
  /** Regenerating cannot help until the workspace has AI credit again. */
  aiCreditExhausted?: boolean;
  onUseAiSuggestion?: () => void;
  onGenerateAiRecommendation?: () => void;
  /** Replaces the default "Use" button, e.g. to choose which translation receives the text. */
  useActions?: ReactNode;
  className?: string;
}) {
  const upgradeHref = useAiFeaturesUpgradeHref();
  const hasSuggestion = Boolean(intelligence.aiSuggestion);
  const canGenerate = Boolean(onGenerateAiRecommendation) && !(error && aiCreditExhausted);
  const showActions = hasSuggestion || canGenerate || Boolean(upgradeHref);

  return (
    <aside
      className={cn(
        "overflow-hidden rounded-2xl bg-muted-faint px-3.5 py-3 ring-1 ring-inset ring-border-faint",
        isLoading && "opacity-80",
        className,
      )}
      aria-busy={isLoading}
    >
      <Row spacing="1u" alignY="center" width="auto">
        <UnicornIcon className="size-3.5 shrink-0 text-success" aria-hidden />
        <Text size="xsmall" weight="medium" tone="subtle">
          <FormattedMessage {...contentEditorEditorPanelMessages.aiRecommendation} />
        </Text>
      </Row>

      <Box paddingTop="1u">
        {error ? (
          <Text size="small" lineHeight="relaxed" tone="critical">
            {error}
          </Text>
        ) : hasSuggestion ? (
          <Rows spacing="1u">
            <Text size="small" lineHeight="relaxed" tone="content">
              {intelligence.aiSuggestion}
            </Text>
            <ContentEditorPluralSuggestionCoverage
              target={pluralTarget}
              suggestion={intelligence.aiSuggestion ?? ""}
            />
            {intelligence.aiReasoning ? (
              <Text size="small" lineHeight="relaxed" tone="subtle">
                <FormattedMessage
                  {...contentEditorEditorPanelMessages.aiReasoning}
                  values={{
                    reasoning: intelligence.aiReasoning,
                    b: (chunks) => (
                      <Text tagName="span" weight="medium" tone="subtlest" size="inherit">
                        {chunks}
                      </Text>
                    ),
                  }}
                />
              </Text>
            ) : null}
          </Rows>
        ) : (
          <Text size="small" lineHeight="relaxed" tone="subtle">
            <FormattedMessage {...contentEditorEditorPanelMessages.aiSuggestionEmpty} />
          </Text>
        )}
      </Box>

      {showActions ? (
        <Box paddingTop="1.5u">
          <Box
            display="flex"
            flexWrap="wrap"
            alignY="center"
            spacing="1u"
            border="top"
            borderTone="faint"
            paddingTop="1.5u"
          >
            {!hasSuggestion ? null : useActions !== undefined ? (
              useActions
            ) : (
              <Button variant="outline" size="xs" onClick={onUseAiSuggestion} disabled={isLoading}>
                <CheckIcon className="size-3" aria-hidden />
                <FormattedMessage {...contentEditorEditorPanelMessages.use} />
              </Button>
            )}
            {upgradeHref ? (
              <UpgradePlanButton
                organizationSlug={upgradeHref.organizationSlug}
                variant="outline"
                size="xs"
              />
            ) : canGenerate ? (
              <Button
                variant={hasSuggestion ? "ghost" : "outline"}
                size="xs"
                onClick={onGenerateAiRecommendation}
                pending={isLoading}
              >
                <ArrowClockwiseIcon className="size-3" aria-hidden data-icon="inline-start" />
                {hasSuggestion ? (
                  <FormattedMessage {...contentEditorEditorPanelMessages.regenerate} />
                ) : (
                  <FormattedMessage {...contentEditorEditorPanelMessages.getRecommendation} />
                )}
              </Button>
            ) : null}
          </Box>
        </Box>
      ) : null}
    </aside>
  );
}
