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
import { useState, type ReactNode } from "react";
import { CheckIcon } from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { FormattedMessage, useIntl } from "react-intl";

import { UpgradePlanButton } from "@/components/billing/upgrade-plan-button";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { useAiFeaturesUpgradeHref } from "@/lib/billing/ai-features-upgrade-href";

import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorSegmentIntelligence } from "@/components/content-editor/shared/types";

export function GenerateAiSuggestionButton({
  isLoading,
  onClick,
}: {
  isLoading?: boolean;
  onClick?: () => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(contentEditorEditorPanelMessages.generateAiSuggestion);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClick}
            disabled={!onClick || isLoading}
            aria-label={label}
          />
        }
      >
        {isLoading ? (
          <Spinner className="size-4" />
        ) : (
          <UnicornIcon className="size-4 text-success" aria-hidden />
        )}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function wrapAiSuggestion(
  trigger: ReactNode,
  panel: ReactNode,
  renderToolbar?: (trigger: ReactNode) => ReactNode,
) {
  const toolbar = renderToolbar ? renderToolbar(trigger) : trigger;
  if (!panel && !toolbar) {
    return null;
  }

  if (!panel) {
    return toolbar;
  }

  if (!toolbar) {
    return panel;
  }

  return (
    <Rows spacing="1.5u">
      {panel}
      {toolbar}
    </Rows>
  );
}

export function ContentEditorSideBySideAiSuggestion({
  intelligence,
  isLoading,
  error,
  aiCreditExhausted = false,
  onUseAiSuggestion,
  onGenerateAiRecommendation,
  renderToolbar,
  pluralTarget,
}: {
  /** The plural the suggestion is for, to say which forms it fills. */
  pluralTarget?: ContentEditorPluralSuggestionTarget;
  intelligence: ContentEditorSegmentIntelligence;
  isLoading: boolean;
  error?: string;
  /** The row's QA check already shows the refusal, and regenerating cannot help. */
  aiCreditExhausted?: boolean;
  onUseAiSuggestion: () => void;
  onGenerateAiRecommendation?: () => void;
  renderToolbar?: (trigger: ReactNode) => ReactNode;
}) {
  const upgradeHref = useAiFeaturesUpgradeHref();
  const [hasRequested, setHasRequested] = useState(false);
  const suggestion = intelligence.aiSuggestion?.trim() ?? "";
  const isOpen = hasRequested || isLoading;

  if (isLoading && !hasRequested) {
    setHasRequested(true);
  }

  if (upgradeHref) {
    return wrapAiSuggestion(
      <UpgradePlanButton
        organizationSlug={upgradeHref.organizationSlug}
        variant="ghost"
        size="xs"
      />,
      null,
      renderToolbar,
    );
  }

  if (!isOpen) {
    if (!onGenerateAiRecommendation) {
      return wrapAiSuggestion(null, null, renderToolbar);
    }

    return wrapAiSuggestion(
      <GenerateAiSuggestionButton
        onClick={() => {
          setHasRequested(true);
          if (!suggestion) {
            onGenerateAiRecommendation();
          }
        }}
      />,
      null,
      renderToolbar,
    );
  }

  if (isLoading && !suggestion && !error) {
    return wrapAiSuggestion(
      null,
      <Box borderRadius="medium" background="faint" paddingX="1.25u" paddingY="1u">
        <Row spacing="0.5u" alignY="center" aria-busy>
          <Spinner className="size-3" />
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...contentEditorEditorPanelMessages.generatingAiSuggestion} />
          </Text>
        </Row>
      </Box>,
      renderToolbar,
    );
  }

  if (error && aiCreditExhausted) {
    return wrapAiSuggestion(null, null, renderToolbar);
  }

  if (error) {
    return wrapAiSuggestion(
      null,
      <Box borderRadius="medium" background="faint" paddingX="1.25u" paddingY="1u">
        <Columns spacing="0.5u" alignY="center">
          <Column width="fluid">
            <Text size="xsmall" tone="critical" lineClamp={1}>
              {error}
            </Text>
          </Column>
          {onGenerateAiRecommendation ? (
            <Column width="content">
              <Button type="button" variant="ghost" size="xs" onClick={onGenerateAiRecommendation}>
                <FormattedMessage {...contentEditorEditorPanelMessages.regenerate} />
              </Button>
            </Column>
          ) : null}
        </Columns>
      </Box>,
      renderToolbar,
    );
  }

  if (!suggestion) {
    return wrapAiSuggestion(
      <GenerateAiSuggestionButton isLoading={isLoading} onClick={onGenerateAiRecommendation} />,
      null,
      renderToolbar,
    );
  }

  return wrapAiSuggestion(
    null,
    <Box
      borderRadius="medium"
      background="faint"
      paddingX="1.25u"
      paddingY="1u"
      aria-busy={isLoading}
    >
      <Columns spacing="0.5u" alignY="start">
        <Column width="content">
          <UnicornIcon className="mt-0.5 size-3.5 text-success" aria-hidden />
        </Column>
        <Column width="fluid">
          <Text size="xsmall" wrapStyle="pretty" lineClamp={2}>
            {suggestion}
          </Text>
          <ContentEditorPluralSuggestionCoverage
            target={pluralTarget}
            suggestion={suggestion}
            className="mt-0.5"
          />
        </Column>
        <Column width="content">
          <Row spacing="0.5u" alignY="center">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onUseAiSuggestion}
              disabled={isLoading}
            >
              <CheckIcon className="size-3" aria-hidden />
              <FormattedMessage {...contentEditorEditorPanelMessages.use} />
            </Button>
            {onGenerateAiRecommendation ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={onGenerateAiRecommendation}
                pending={isLoading}
              >
                <FormattedMessage {...contentEditorEditorPanelMessages.regenerate} />
              </Button>
            ) : null}
          </Row>
        </Column>
      </Columns>
    </Box>,
    renderToolbar,
  );
}
