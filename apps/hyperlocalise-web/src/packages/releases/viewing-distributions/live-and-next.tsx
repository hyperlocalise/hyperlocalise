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
"use client";

import type { ReactNode } from "react";
import { WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { LoadError } from "@/components/ui/load-error";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { ExactTime } from "@/components/ui/relative-time";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Text, TypographyP, type TypographyTone } from "@/components/ui/typography";
import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";
import { WaitingChanges } from "@/packages/releases/browsing-distributions/distribution-list";
import type { ReleaseLoad } from "@/packages/releases/browsing-distributions/release-load";
import type { ReleaseSummary } from "@/packages/releases/comparing-releases/release-comparisons";
import { personName } from "@/packages/releases/comparing-releases/release-person";
import type { LanguageDelivery } from "@/packages/releases/delivering-languages/language-delivery";
import {
  leftOutCount,
  type ReleaseReview,
} from "@/packages/releases/reviewing-releases/release-review";

import { distributionDetailMessages as messages } from "./distribution-detail.messages";

export type NextRelease = Pick<ReleaseReview, "totals" | "locales">;

/** What apps get from a distribution now, beside what its next release would change. */
export function LiveAndNext({
  distribution,
  delivery,
  release,
  next,
}: {
  distribution: Distribution;
  delivery: ReleaseLoad<LanguageDelivery>;
  /** The live release with who published it, once its history is here. */
  release: ReleaseSummary | undefined;
  next: ReleaseLoad<NextRelease>;
}) {
  const isFirst = distribution.latestRelease === null;
  return (
    <Box overflow="hidden" border="standard" borderRadius="panel">
      <Grid columns={{ base: 1, small: 2 }}>
        <Half
          status={isFirst ? "queued" : "done"}
          label={isFirst ? messages.appsGetNothing : messages.appsGetNow}
        >
          {isFirst ? (
            <TypographyP size="small">
              <FormattedMessage {...messages.addressLater} />
            </TypographyP>
          ) : (
            <LiveRelease distribution={distribution} delivery={delivery} release={release} />
          )}
        </Half>
        <Half
          status="waiting"
          label={isFirst ? messages.inFirstRelease : messages.waitingForNext}
          background="primary"
        >
          <NextChanges distribution={distribution} next={next} isFirst={isFirst} />
        </Half>
      </Grid>
    </Box>
  );
}

function Half({
  status,
  label,
  background,
  children,
}: {
  status: StatusKind;
  label: MessageDescriptor;
  background?: "primary";
  children: ReactNode;
}) {
  const intl = useIntl();
  return (
    <Box
      tagName="section"
      aria-label={intl.formatMessage(label)}
      background={background}
      padding="3u"
      display="flex"
      flexDirection="column"
      spacing="1.5u"
      minWidth="0"
    >
      <StatusBadge status={status}>
        <FormattedMessage {...label} />
      </StatusBadge>
      {children}
    </Box>
  );
}

function LiveRelease({
  distribution,
  delivery,
  release,
}: {
  distribution: Distribution;
  delivery: ReleaseLoad<LanguageDelivery>;
  release: ReleaseSummary | undefined;
}) {
  const intl = useIntl();
  const { latestRelease } = distribution;
  // After a failed release apps still get the one before it, which only the server knows.
  const known = latestRelease?.status === "success" ? latestRelease : null;
  const sequence = delivery.data?.live?.sequence ?? known?.sequence;
  const releasedAt = release?.releasedAt ?? known?.releasedAt;
  const loadable = delivery.data?.locales.filter(
    (locale) => locale.isInLiveRelease && locale.isEnabled,
  );
  return (
    <>
      <Box display="grid" spacing="0.5u">
        {sequence === undefined ? (
          <Skeleton height={8} width={32} />
        ) : (
          <Text size="xxlarge" weight="semibold">
            <FormattedMessage {...messages.releaseNumber} values={{ sequence }} />
          </Text>
        )}
        <Row spacing="1u" spacingY="0.5u" alignY="center" wrap="wrap" constrainChildren={false}>
          {release ? (
            <Row tagName="span" spacing="1u" alignY="center" constrainChildren={false} width="auto">
              {release.publishedBy ? (
                <PersonAvatar
                  size="xs"
                  userId={release.publishedBy.id}
                  name={personName(intl, release.publishedBy)}
                />
              ) : null}
              <Text tagName="span" size="small">
                {personName(intl, release.publishedBy)}
              </Text>
            </Row>
          ) : null}
          {releasedAt ? (
            <Text tagName="span" size="small">
              <ExactTime value={releasedAt} />
            </Text>
          ) : null}
        </Row>
      </Box>
      {loadable ? (
        <TypographyP size="small">
          <FormattedMessage
            {...messages.liveStrings}
            values={{
              strings: intl.formatMessage(messages.stringCount, {
                count: loadable.reduce(
                  (total, { publishedStrings }) => total + (publishedStrings ?? 0),
                  0,
                ),
              }),
              languages: intl.formatMessage(messages.languageCount, { count: loadable.length }),
            }}
          />
        </TypographyP>
      ) : delivery.isPending ? (
        <Skeleton height={5} width={44} />
      ) : null}
    </>
  );
}

function NextChanges({
  distribution,
  next,
  isFirst,
}: {
  distribution: Distribution;
  next: ReleaseLoad<NextRelease>;
  isFirst: boolean;
}) {
  const settings =
    (distribution.unreleasedChanges?.length ?? 0) > 0 ? (
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <Text tagName="span" size="small">
          <FormattedMessage {...messages.settingsChanged} />
        </Text>
        <WaitingChanges distribution={distribution} />
      </Row>
    ) : null;

  if (!next.data) {
    return (
      <>
        {next.isPending ? (
          <Box display="grid" spacing="1u" aria-busy="true">
            <Skeleton height={8} width="2/3" />
            <Skeleton height={5} width="1/2" />
          </Box>
        ) : (
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.reviewFailed} />}
            description={next.error?.message}
            onRetry={() => void next.refetch()}
          />
        )}
        {settings}
      </>
    );
  }

  const { totals, locales } = next.data;
  const leftOut = locales.reduce((total, locale) => total + leftOutCount(locale), 0);
  const hasChanges = totals.added + totals.updated + totals.removed > 0;
  return (
    <>
      {isFirst ? (
        <Figure count={totals.publishedEntries} word={messages.approvedStrings} tone="positive" />
      ) : hasChanges ? (
        <Row spacing="3u" spacingY="0.5u" alignY="baseline" wrap="wrap" constrainChildren={false}>
          <Figure count={totals.added} word={messages.newStrings} tone="positive" />
          <Figure count={totals.updated} word={messages.changedStrings} tone="primary" />
          <Figure count={totals.removed} word={messages.removedStrings} tone="critical" />
        </Row>
      ) : settings ? null : (
        <TypographyP size="small">
          <FormattedMessage {...messages.nothingWaits} />
        </TypographyP>
      )}
      {settings}
      {leftOut > 0 ? (
        <Row spacing="1u" alignY="center" constrainChildren={false}>
          <Text tagName="span" size="small" tone="warn">
            <WarningIcon weight="fill" className="size-4" aria-hidden />
          </Text>
          <Text tagName="span" size="small">
            <FormattedMessage {...messages.leftOut} values={{ count: leftOut }} />
          </Text>
        </Row>
      ) : null}
    </>
  );
}

/** One number with what it counts. A zero is quiet. */
function Figure({
  count,
  word,
  tone,
}: {
  count: number;
  word: MessageDescriptor;
  tone: TypographyTone;
}) {
  const intl = useIntl();
  return (
    <Row tagName="span" spacing="0.5u" alignY="baseline" constrainChildren={false} width="auto">
      <Text
        tagName="span"
        size="xxlarge"
        weight="semibold"
        numeric="tabular"
        tone={count === 0 ? "subtle" : tone}
      >
        {intl.formatNumber(count)}
      </Text>
      <Text tagName="span" size="small">
        <FormattedMessage {...word} values={{ count }} />
      </Text>
    </Row>
  );
}
