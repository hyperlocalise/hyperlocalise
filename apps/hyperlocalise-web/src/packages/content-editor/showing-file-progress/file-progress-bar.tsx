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
import { WarningCircleIcon } from "@phosphor-icons/react";
import { useRef, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { QueriesIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Meter } from "@/components/ui/meter";
import { Separator } from "@/components/ui/separator";
import { StatusMark } from "@/components/ui/status-badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatPercentDone, percentOf } from "@/lib/primitives/percent-done";

import type { FileCountFilter, FileCounts } from "./file-progress";
import { fileProgressBarMessages as messages } from "./file-progress-bar.messages";
import { useFittingDetail } from "./use-fitting-detail";

/** From here on a number is shortened, so that the bar fits every file. */
const SHORTENED_FROM = 1000;

function useShortNumber() {
  const intl = useIntl();
  return (value: number) =>
    value < SHORTENED_FROM
      ? intl.formatNumber(value)
      : intl.formatNumber(value, { notation: "compact", maximumFractionDigits: 1 });
}

function CountItem({
  name,
  icon,
  count,
  isActive,
  showName,
  onPress,
}: {
  name: MessageDescriptor;
  icon: ReactNode;
  count: number;
  isActive: boolean;
  showName: boolean;
  /** Without it the strings can't be filtered this way, and the number is text. */
  onPress?: () => void;
}) {
  const intl = useIntl();
  const shorten = useShortNumber();
  const content = (
    <>
      {icon}
      <Text tagName="span" size="inherit" numeric="tabular">
        {shorten(count)}
      </Text>
      {/* The space keeps the number and the name two words. */}{" "}
      {showName ? (
        <Box tagName="span" flexSize="fixed">
          <FormattedMessage {...name} />
        </Box>
      ) : (
        <VisuallyHidden>
          <FormattedMessage {...name} />
        </VisuallyHidden>
      )}
    </>
  );

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          onPress ? (
            <Button
              type="button"
              variant="ghost"
              size="compact"
              aria-pressed={isActive}
              onClick={onPress}
            />
          ) : (
            <Box
              tagName="span"
              display="inline-flex"
              alignY="center"
              spacing="0.5u"
              paddingX="1u"
              textSize="xsmall"
            />
          )
        }
      >
        {content}
      </TooltipTrigger>
      <TooltipContent side="top">
        <FormattedMessage
          {...messages.exactCount}
          values={{ name: intl.formatMessage(name), count }}
        />
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * How far the open file is, in the bar at the bottom of the editor. Each number shows only its
 * strings, and pressed again shows them all.
 */
export function FileProgressBar({
  locale,
  counts,
  activeFilter,
  canFilterBy,
  onFilterChange,
}: {
  locale: string;
  counts: FileCounts;
  /** The filter that the list has now, when it is one of the numbers. */
  activeFilter: FileCountFilter | null;
  /** Not every connected tool can filter by every number. */
  canFilterBy: (filter: FileCountFilter) => boolean;
  /** Null shows every string. */
  onFilterChange: (filter: FileCountFilter | null) => void;
}) {
  const intl = useIntl();
  const shorten = useShortNumber();
  const { total, untranslated, needsReview, approved, wordsLeft, qaIssues, openQueries } = counts;
  const barRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  // First the words go, then the meter, and then the names, which screen readers still read.
  const hidden = useFittingDetail(barRef, {
    mostHidden: 3,
    contentKey: JSON.stringify([intl.locale, locale, counts]),
  });
  const percent = formatPercentDone(intl, percentOf(approved, total));

  const item = (
    filter: FileCountFilter,
    name: MessageDescriptor,
    count: number,
    icon: ReactNode,
  ) => (
    <CountItem
      name={name}
      icon={icon}
      count={count}
      isActive={activeFilter === filter}
      showName={hidden < 3 && !isMobile}
      onPress={
        canFilterBy(filter)
          ? () => onFilterChange(activeFilter === filter ? null : filter)
          : undefined
      }
    />
  );

  return (
    <Box
      ref={barRef}
      role="group"
      aria-label={intl.formatMessage(messages.label)}
      display="flex"
      flexSize="grow"
      alignY="center"
      spacing="0.5u"
      minWidth="0"
      overflow="hidden"
      textSize="xsmall"
    >
      <Box
        hideBelow="medium"
        display="flex"
        flexSize="fixed"
        alignY="center"
        spacing="1u"
        paddingStart="1u"
      >
        <Language locale={locale} show="code" />
        {hidden < 2 ? (
          <Column width="5rem" alignY="center">
            <Meter
              label={intl.formatMessage(messages.approvedShare)}
              value={approved}
              max={total}
              segments={[
                { value: approved, tone: "positive" },
                { value: needsReview, tone: "warning" },
              ]}
            />
          </Column>
        ) : null}
      </Box>
      <Tooltip>
        <TooltipTrigger
          render={
            <Box tagName="span" display="inline-flex" paddingX="0.5u" textNumeric="tabular" />
          }
        >
          {percent}
        </TooltipTrigger>
        <TooltipContent side="top">
          <FormattedMessage {...messages.percentApproved} values={{ percent }} />
        </TooltipContent>
      </Tooltip>
      {wordsLeft === undefined || hidden > 0 ? null : (
        <Box hideBelow="medium" display="flex" flexSize="fixed">
          <Tooltip>
            <TooltipTrigger
              render={
                <Box tagName="span" display="inline-flex" paddingX="0.5u" textNumeric="tabular" />
              }
            >
              <FormattedMessage
                {...messages.wordsLeft}
                values={{ count: wordsLeft, shown: shorten(wordsLeft) }}
              />
            </TooltipTrigger>
            <TooltipContent side="top">
              <FormattedMessage {...messages.wordsLeftExact} values={{ count: wordsLeft }} />
            </TooltipContent>
          </Tooltip>
        </Box>
      )}
      <Separator orientation="vertical" length="short" />
      {item(
        "untranslated",
        messages.untranslated,
        untranslated,
        <StatusMark status="queued" size="small" />,
      )}
      {item(
        "needs_review",
        messages.needsReview,
        needsReview,
        <StatusMark status={needsReview > 0 ? "waiting" : "queued"} size="small" />,
      )}
      <Box hideBelow="medium" display="flex">
        {item(
          "reviewed",
          messages.approved,
          approved,
          <StatusMark status={approved > 0 ? "done" : "queued"} size="small" />,
        )}
      </Box>
      {qaIssues === undefined && openQueries === undefined ? null : (
        <Separator orientation="vertical" length="short" />
      )}
      {qaIssues === undefined
        ? null
        : item(
            "qa_issues",
            messages.qaIssues,
            qaIssues,
            <Text tagName="span" size="inherit" tone={qaIssues > 0 ? "critical" : "subtlest"}>
              <WarningCircleIcon aria-hidden className="size-3.5" />
            </Text>,
          )}
      {openQueries === undefined
        ? null
        : item(
            "has_issues",
            messages.openQueries,
            openQueries,
            <Text tagName="span" size="inherit" tone={openQueries > 0 ? "info" : "subtlest"}>
              <QueriesIcon aria-hidden className="size-3.5" />
            </Text>,
          )}
    </Box>
  );
}
