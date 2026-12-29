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
import { contentLang } from "@/lib/i18n/content-language";
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { Section } from "@/components/ui/section";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { evalProblemMessages } from "./eval-problems.messages";
import type { EvalAnswer, EvalStringFilter, EvalStringResult, EvalTestSet } from "./eval";
import { evalStringsMessages as messages } from "./eval-strings.messages";

const FILTERS = ["all", "candidate", "baseline", "tie", "none"] as const;
const ACCEPTED = "accepted";

/** The strings of an eval with both translations, those the new version lost first. */
export function EvalStrings({
  results,
  testSet,
  error,
  onRetry,
  filter,
  onFilterChange,
  onMore,
  loadingMore,
  onExport,
}: {
  /** Undefined while they load. */
  results: readonly EvalStringResult[] | undefined;
  testSet: Pick<EvalTestSet, "sourceLocale" | "targetLocale">;
  /** They didn't load. */
  error: boolean;
  onRetry: () => void;
  filter: EvalStringFilter;
  onFilterChange: (filter: EvalStringFilter) => void;
  /** Left out when every string is shown. */
  onMore?: () => void;
  loadingMore: boolean;
  /** Saves every string as a file for spreadsheets. */
  onExport: () => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [exporting, setExporting] = useState(false);

  async function exportAll() {
    failure.clear();
    setExporting(true);
    try {
      await onExport();
    } catch (cause) {
      failure.show(intl.formatMessage(messages.exportFailed), cause);
    } finally {
      setExporting(false);
    }
  }

  return (
    <Section
      title={<FormattedMessage {...messages.title} />}
      actions={
        <Button
          type="button"
          variant="outline"
          pending={exporting}
          onClick={() => void exportAll()}
        >
          <DownloadSimpleIcon />
          <FormattedMessage {...messages.export} />
        </Button>
      }
    >
      {failure.notice}
      <SegmentedControl
        variant="pill"
        size="compact"
        aria-label={intl.formatMessage(messages.filter)}
        value={filter}
        onValueChange={onFilterChange}
      >
        {FILTERS.map((option) => (
          <SegmentedControlItem key={option} value={option}>
            <FormattedMessage {...messages[option]} />
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      {error ? (
        <LoadError
          size="compact"
          title={intl.formatMessage(messages.loadFailed)}
          onRetry={onRetry}
        />
      ) : !results ? (
        <Skeleton height={200} width="full" />
      ) : results.length === 0 ? (
        <Empty size="compact" frame="outline">
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage {...messages.empty} />
            </EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <Rows spacing="1.5u">
          <List variant="divided" frame="outline" aria-label={intl.formatMessage(messages.title)}>
            {results.map((result) => (
              <ListItem key={result.stringId}>
                <EvalString result={result} testSet={testSet} />
              </ListItem>
            ))}
          </List>
          {onMore ? (
            <Row spacing="0" alignX="center">
              <Button type="button" variant="outline" pending={loadingMore} onClick={onMore}>
                <FormattedMessage {...messages.more} />
              </Button>
            </Row>
          ) : null}
        </Rows>
      )}
    </Section>
  );
}

function EvalString({
  result,
  testSet: { sourceLocale, targetLocale },
}: {
  result: EvalStringResult;
  testSet: Pick<EvalTestSet, "sourceLocale" | "targetLocale">;
}) {
  const { winner, decidedBy, sourceText } = result;
  const loser = winner === "candidate" ? "baseline" : winner === "baseline" ? "candidate" : null;
  const why =
    decidedBy === "checks"
      ? messages.byChecks
      : decidedBy === "identical"
        ? messages.identical
        : null;
  return (
    <Rows spacing="1.5u" minWidth="0">
      <Row spacing="1u" alignY="center" wrap="wrap">
        <Badge
          appearance="muted"
          intent={
            winner === "candidate" ? "success" : winner === "baseline" ? "warning" : "neutral"
          }
        >
          <FormattedMessage {...messages[winner ?? "none"]} />
        </Badge>
        {why ? (
          <Text tagName="span" size="xsmall" tone="subtle">
            <FormattedMessage {...why} />
          </Text>
        ) : null}
        <Text tagName="span" size="xsmall" tone="subtle" font="mono" breakBehavior="anywhere">
          {result.key}
        </Text>
      </Row>
      <DescriptionList labelWidth="wide">
        <DescriptionItem label={<FormattedMessage {...messages.source} />}>
          <Text size="small" lang={contentLang(sourceLocale)} dir="auto" breakBehavior="anywhere">
            <MessageText text={sourceText} />
          </Text>
        </DescriptionItem>
        {(["baseline", "candidate"] as const).map((role) => (
          <DescriptionItem
            key={role}
            label={
              <FormattedMessage {...(role === "baseline" ? messages.current : messages.new)} />
            }
          >
            <Answer answer={result[role]} source={sourceText} locale={targetLocale} />
            {role === loser ? <Verdict result={result} /> : null}
          </DescriptionItem>
        ))}
        <DescriptionItem label={<FormattedMessage {...messages.reference} />}>
          <Text
            size="small"
            tone="subtle"
            lang={contentLang(targetLocale)}
            dir="auto"
            breakBehavior="anywhere"
          >
            <MessageText text={result.referenceText} source={sourceText} />
          </Text>
          {result.referenceFromAI ? (
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...messages.referenceFromAI} />
            </Text>
          ) : null}
        </DescriptionItem>
      </DescriptionList>
    </Rows>
  );
}

/** What the judge found wrong with a translation. */
function Verdict({ result: { problem, reason } }: { result: EvalStringResult }) {
  const intl = useIntl();
  const kind = problem ? intl.formatMessage(evalProblemMessages[problem]) : null;
  if (!kind && !reason) return null;
  return (
    <Text size="xsmall" tone="subtle" breakBehavior="anywhere">
      {kind && reason ? (
        <FormattedMessage
          {...messages.verdict}
          values={{ kind, reason: <ReasonText key="reason" text={reason} /> }}
        />
      ) : (
        (kind ?? <ReasonText text={reason!} />)
      )}
    </Text>
  );
}

/** The judge writes in English, whatever the app's language is. */
const ReasonText = ({ text }: { text: string }) => (
  <Text tagName="span" size="xsmall" tone="subtle" lang="en" dir="auto">
    {text}
  </Text>
);

function Answer({
  answer,
  source,
  locale,
}: {
  answer: EvalAnswer | null;
  source: string;
  locale: string;
}) {
  if (!answer?.text) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.noTranslation} />
      </Text>
    );
  }
  return (
    <Row spacing="1u" alignY="center" wrap="wrap">
      <Text size="small" lang={contentLang(locale)} dir="auto" breakBehavior="anywhere">
        <MessageText text={answer.text} source={source} />
      </Text>
      {answer.status === ACCEPTED ? null : (
        <Badge size="xs" appearance="muted" intent="destructive">
          <FormattedMessage {...messages.broken} />
        </Badge>
      )}
    </Row>
  );
}
