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
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { Row } from "@/components/ui/layout/row";
import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Meter, MeterSwatch } from "@/components/ui/meter";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Language } from "@/components/ui/language";
import { percentDone } from "@/lib/primitives/percent-done";

import { contentEditorPushProgressMessages as messages } from "./push-progress.messages";

// All that is translated, approved or not, so not amber: amber waits for review.
const TRANSLATED_TEXT_CLASS = "text-foreground";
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
        translated: percentDone(translated),
        approved: percentDone(approved),
      })}
      segments={[
        { value: approved, tone: "positive" },
        { value: translated - approved, tone: "warning" },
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
              translated: percentDone(translationProgress),
              approved: percentDone(approvalProgress),
            })}
          />
        }
      >
        <span className={cn("inline-block w-[4.5ch] text-end", TRANSLATED_TEXT_CLASS)}>
          <FormattedMessage
            {...messages.translationPercent}
            values={{ percent: percentDone(translationProgress) }}
          />
        </span>
        <Text tagName="span" size="inherit" aria-hidden>
          ·
        </Text>
        <span className={cn("inline-block w-[4.5ch] text-end", APPROVED_TEXT_CLASS)}>
          <FormattedMessage
            {...messages.approvalPercent}
            values={{ percent: percentDone(approvalProgress) }}
          />
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {intl.formatMessage(messages.progressLabel, {
          translated: percentDone(translationProgress),
          approved: percentDone(approvalProgress),
        })}
      </TooltipContent>
    </Tooltip>
  );
}

const FIRST_LOCALES = 6;

/** How far each locale of an item is. Of many locales, the first show until people ask for all. */
export function ContentEditorPushLocaleProgressRows({
  locales,
}: {
  locales: readonly {
    locale: string;
    translationProgress: number;
    approvalProgress: number;
  }[];
}) {
  const [showsAll, setShowsAll] = useState(false);
  if (locales.length === 0) {
    return null;
  }
  // A button for one more locale takes the room of that locale.
  const shown =
    showsAll || locales.length <= FIRST_LOCALES + 1 ? locales : locales.slice(0, FIRST_LOCALES);
  const hiddenCount = locales.length - shown.length;
  return (
    <Rows spacing="0.5u">
      <Grid columns={{ base: 1, small: 2 }} spacingX="3u" spacingY="0.5u">
        {shown.map((row) => (
          <Grid
            key={row.locale}
            columns={["6rem", "fill", "auto"]}
            spacing="1u"
            alignY="center"
            textSize="xsmall"
          >
            <Language locale={row.locale} show="code" />
            <ContentEditorPushProgressBar
              locale={row.locale}
              translationProgress={row.translationProgress}
              approvalProgress={row.approvalProgress}
            />
            <ContentEditorPushProgressPercents
              translationProgress={row.translationProgress}
              approvalProgress={row.approvalProgress}
            />
          </Grid>
        ))}
      </Grid>
      {hiddenCount > 0 ? (
        <Row spacing="0">
          <Button type="button" variant="link" size="xs" onClick={() => setShowsAll(true)}>
            <FormattedMessage {...messages.moreLocales} values={{ count: hiddenCount }} />
          </Button>
        </Row>
      ) : null}
    </Rows>
  );
}

/** Says what the colors of the progress bars mean. */
export function ContentEditorPushProgressLegend() {
  return (
    <Row spacing="1.5u" alignY="center" width="auto" textSize="xsmall">
      <Row spacing="0.5u" alignY="center" width="auto">
        <MeterSwatch tone="warning" />
        <FormattedMessage {...messages.translated} />
      </Row>
      <Row spacing="0.5u" alignY="center" width="auto">
        <MeterSwatch tone="positive" />
        <FormattedMessage {...messages.approved} />
      </Row>
    </Row>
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
        <ArrowClockwiseIcon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
