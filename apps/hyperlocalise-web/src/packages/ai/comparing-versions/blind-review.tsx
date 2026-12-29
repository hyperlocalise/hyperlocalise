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
import type { ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { blindReviewMessages as messages } from "./blind-review.messages";
import type { BlindChoice, BlindPair, EvalTestSet } from "./eval";

const CHOICES = [
  { choice: "first", key: "1", message: messages.chooseFirst },
  { choice: "second", key: "2", message: messages.chooseSecond },
  { choice: "tie", key: "3", message: messages.chooseTie },
] as const satisfies readonly { choice: BlindChoice; key: string; message: object }[];

/** Two translations of one string at a time, to pick the better one without knowing their versions. */
export function BlindReview({
  pair,
  testSet,
  error,
  onRetry,
  comparedCount,
  onChoose,
  evalLink,
}: {
  /** The next one to compare. Undefined while it loads, null when none is left. */
  pair: BlindPair | null | undefined;
  /** For the languages of the texts. */
  testSet: Pick<EvalTestSet, "sourceLocale" | "targetLocale"> | undefined;
  /** The pairs didn't load. */
  error: boolean;
  onRetry: () => void;
  /** Since the page was opened. */
  comparedCount: number;
  /** Goes on to the next pair at once, and rejects when the choice wasn't saved. */
  onChoose: (pair: BlindPair, choice: BlindChoice) => Promise<void>;
  /** A link without content to the eval. Left out for people who can't open it. */
  evalLink?: ReactElement;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();

  function choose(choice: BlindChoice) {
    if (!pair) return;
    failure.clear();
    onChoose(pair, choice).catch((cause: unknown) =>
      failure.show(intl.formatMessage(messages.saveFailed), cause),
    );
  }

  useShortcutGroup(
    pair
      ? {
          id: "blind-review",
          label: intl.formatMessage(messages.title),
          priority: SHORTCUT_PRIORITY.page,
          shortcuts: CHOICES.map(({ choice, key, message }) => ({
            id: choice,
            keys: key,
            label: intl.formatMessage(message),
            run: () => choose(choice),
          })),
        }
      : null,
  );

  return (
    <PageShell layout="column" spacing="3u" data-testid="page-blind-review">
      <PageHeader
        titleVisibility="visible"
        title={intl.formatMessage(messages.title)}
        description={intl.formatMessage(messages.description)}
      />
      {failure.notice}
      {pair ? (
        <>
          <Rows spacing="0.5u">
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.source} />
            </Text>
            <Text
              size="large"
              lang={contentLang(testSet?.sourceLocale)}
              dir="auto"
              breakBehavior="anywhere"
            >
              <MessageText text={pair.sourceText} />
            </Text>
            {pair.key ? (
              <Text size="xsmall" tone="subtle" font="mono" breakBehavior="anywhere">
                {pair.key}
              </Text>
            ) : null}
          </Rows>
          <Grid columns={{ base: 1, medium: 2 }} spacing="2u">
            {(["first", "second"] as const).map((position) => (
              <Card key={position} role="group" aria-label={intl.formatMessage(messages[position])}>
                <CardContent spacing="1u">
                  <Text size="small" tone="subtle">
                    <FormattedMessage {...messages[position]} />
                  </Text>
                  <Text
                    size="large"
                    lang={contentLang(testSet?.targetLocale)}
                    dir="auto"
                    breakBehavior="anywhere"
                  >
                    <MessageText text={pair[position]} source={pair.sourceText} />
                  </Text>
                </CardContent>
              </Card>
            ))}
          </Grid>
          <Row spacing="1u" wrap="wrap" alignY="center" constrainChildren={false}>
            {CHOICES.map(({ choice, key, message }) => (
              <Button
                key={choice}
                type="button"
                variant="outline"
                size="lg"
                onClick={() => choose(choice)}
              >
                <FormattedMessage {...message} />
                <Shortcut keys={key} />
              </Button>
            ))}
          </Row>
          <Text role="status" size="small" tone="subtle" numeric="tabular">
            <FormattedMessage {...messages.compared} values={{ count: comparedCount }} />
          </Text>
        </>
      ) : error ? (
        <LoadError title={intl.formatMessage(messages.loadFailed)} onRetry={onRetry} />
      ) : pair === undefined ? (
        <Skeleton height={240} width="full" />
      ) : (
        <Empty>
          <EmptyMedia>
            <EmptyScene scene="rest" />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage {...messages.doneTitle} />
            </EmptyTitle>
            <EmptyDescription>
              <FormattedMessage {...(evalLink ? messages.doneDescription : messages.thanks)} />
            </EmptyDescription>
          </EmptyHeader>
          {evalLink ? (
            <EmptyContent>
              <Button render={evalLink}>
                <FormattedMessage {...messages.openEval} />
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      )}
    </PageShell>
  );
}
