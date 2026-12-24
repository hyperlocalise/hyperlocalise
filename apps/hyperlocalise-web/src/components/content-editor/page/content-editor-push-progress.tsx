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
import { Column } from "@/components/ui/layout/column";
import { Alert } from "@/components/ui/alert";
import { ArrowClockwiseIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Meter } from "@/components/ui/meter";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Language } from "@/components/ui/language";

import { contentEditorPushProgressMessages as messages } from "./content-editor-push-progress.messages";

const TRANSLATED_TEXT_CLASS = "text-info";
const APPROVED_TEXT_CLASS = "text-success";

function clampPercent(value: number) {
  return Math.min(100, Math.max(0, value));
}

function ContentEditorPushProgressBar({
  locale,
  translationProgress,
  approvalProgress,
}: {
  locale: string;
  translationProgress: number;
  approvalProgress: number;
}) {
  const intl = useIntl();
  const translated = clampPercent(translationProgress);
  const approved = Math.min(translated, clampPercent(approvalProgress));
  return (
    <Meter
      label={intl.formatMessage(messages.progressBarLabel, {
        locale,
        translated,
        approved,
      })}
      segments={[
        { value: approved, tone: "positive" },
        { value: translated - approved, tone: "primary" },
      ]}
    />
  );
}

export function ContentEditorPushProgressPercents({
  translationProgress,
  approvalProgress,
}: {
  translationProgress: number;
  approvalProgress: number;
}) {
  const intl = useIntl();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            className="inline-flex items-center gap-1 font-mono tabular-nums"
            aria-label={intl.formatMessage(messages.progressLabel, {
              translated: translationProgress,
              approved: approvalProgress,
            })}
          />
        }
      >
        <span className={cn("inline-block w-[4.5ch] text-end", TRANSLATED_TEXT_CLASS)}>
          <FormattedMessage
            {...messages.translationPercent}
            values={{ percent: translationProgress }}
          />
        </span>
        <Text tagName="span" size="inherit" aria-hidden>
          ·
        </Text>
        <span className={cn("inline-block w-[4.5ch] text-end", APPROVED_TEXT_CLASS)}>
          <FormattedMessage {...messages.approvalPercent} values={{ percent: approvalProgress }} />
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {intl.formatMessage(messages.progressLabel, {
          translated: translationProgress,
          approved: approvalProgress,
        })}
      </TooltipContent>
    </Tooltip>
  );
}

export function ContentEditorPushLocaleProgressRows({
  locales,
}: {
  locales: readonly {
    locale: string;
    translationProgress: number;
    approvalProgress: number;
  }[];
}) {
  if (locales.length === 0) {
    return null;
  }
  return (
    <Box
      tagName="span"
      display="flex"
      flexDirection="column"
      spacing="0.5u"
      textSize="xsmall"
      paddingTop="0.5u"
    >
      {locales.map((row) => (
        <Row tagName="span" key={row.locale} spacing="1u" alignY="center" textTone="subtle">
          <Text tagName="span" flexSize="fixed" size="inherit">
            <Language locale={row.locale} show="code" />
          </Text>
          <Column tagName="span" minWidth="2.5rem" alignY="center">
            <ContentEditorPushProgressBar
              locale={row.locale}
              translationProgress={row.translationProgress}
              approvalProgress={row.approvalProgress}
            />
          </Column>
          <Box tagName="span" flexSize="fixed">
            <ContentEditorPushProgressPercents
              translationProgress={row.translationProgress}
              approvalProgress={row.approvalProgress}
            />
          </Box>
        </Row>
      ))}
    </Box>
  );
}

export function ContentEditorPushRefreshButton({
  fetching,
  disabled,
  onRefresh,
}: {
  fetching: boolean;
  disabled: boolean;
  onRefresh: () => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.refresh);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            selfAlign="end"
            pending={fetching}
            disabled={disabled}
            onClick={onRefresh}
            aria-label={label}
          />
        }
      >
        <ArrowClockwiseIcon className="size-3.5" aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function ContentEditorPushApproveHint() {
  return (
    <Alert announce="static" intent="warning" size="compact">
      <WarningIcon aria-hidden />
      <Text tone="content" size="inherit">
        <FormattedMessage {...messages.approveHint} />
      </Text>
    </Alert>
  );
}
