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
import type { ReactElement, ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Meter } from "@/components/ui/meter";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";
import type { GalleryAttention } from "@/packages/screenshots/describing-screenshots/gallery";

import { screenshotsPageMessages as messages } from "./screenshots-page.messages";

/** How many of the branch's strings have a picture. */
export type GalleryCoverage = {
  totalStrings: number;
  coveredStrings: number;
  /** In whole percents. `pending` is what automatic matches add once someone accepts them. */
  percents: { covered: number; pending: number };
  uncoveredStrings: number;
  /** The file with the most strings that have no picture. */
  mostUncoveredFile: string | null;
};

/** What a figure leads to, in the words under it. */
function FigureLink({
  render,
  onClick,
  children,
}: {
  render?: ReactElement;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="link"
      size="xs"
      height="content"
      align="start"
      render={render}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/** Strings with and without a picture, and what in the gallery needs a person. */
export function GalleryFigures({
  coverage,
  attention,
  isLoading,
  editorLink,
  onShow,
}: {
  /** Null when the branch has no strings, or when the count did not load. */
  coverage: GalleryCoverage | null;
  attention: GalleryAttention | null;
  isLoading: boolean;
  /** Opens the content editor on the strings without a picture. */
  editorLink?: ReactElement;
  /** Shows only the items behind a figure. */
  onShow: (filter: "auto_matches" | "needs_fix") => void;
}) {
  const intl = useIntl();
  if (isLoading) return <StatGroupSkeleton count={4} meters minColumns={2} />;
  if (!coverage && !attention) return null;
  const toFix = attention ? attention.refusedCount + attention.unresolvedCount : 0;
  return (
    <StatGroup minColumns={2}>
      {coverage ? (
        <Stat
          label={intl.formatMessage(messages.figureCovered)}
          value={intl.formatNumber(coverage.percents.covered / 100, { style: "percent" })}
          detail={
            <FormattedMessage
              {...messages.figureCoveredDetail}
              values={{ covered: coverage.coveredStrings, total: coverage.totalStrings }}
            />
          }
          chart={
            <Meter
              label={intl.formatMessage(messages.figureCovered)}
              // Pending matches still need a review, so they don't count as covered.
              value={coverage.percents.covered}
              segments={[
                { value: coverage.percents.covered, tone: "positive" },
                { value: coverage.percents.pending, tone: "warning" },
              ]}
            />
          }
        />
      ) : null}
      {attention ? (
        <Stat
          label={intl.formatMessage(messages.figureReview)}
          value={intl.formatNumber(attention.toReviewCount)}
          tone={attention.toReviewCount > 0 ? "warning" : undefined}
          detail={
            attention.toReviewCount > 0 ? (
              <FigureLink onClick={() => onShow("auto_matches")}>
                <FormattedMessage
                  {...messages.figureReviewDetail}
                  values={{ count: attention.toReviewItems }}
                />
              </FigureLink>
            ) : (
              <FormattedMessage {...messages.figureReviewNone} />
            )
          }
        />
      ) : null}
      {coverage ? (
        <Stat
          label={intl.formatMessage(messages.figureUncovered)}
          value={intl.formatNumber(coverage.uncoveredStrings)}
          detail={
            coverage.uncoveredStrings === 0 ? (
              <FormattedMessage {...messages.figureUncoveredNone} />
            ) : (
              <FigureLink render={editorLink}>
                {coverage.mostUncoveredFile ? (
                  <FormattedMessage
                    {...messages.figureUncoveredFile}
                    values={{ file: coverage.mostUncoveredFile.split("/").at(-1) }}
                  />
                ) : (
                  <FormattedMessage {...messages.figureUncoveredOpen} />
                )}
              </FigureLink>
            )
          }
        />
      ) : null}
      {attention ? (
        <Stat
          label={intl.formatMessage(messages.figureFix)}
          value={intl.formatNumber(toFix)}
          tone={toFix > 0 ? "critical" : undefined}
          detail={
            toFix > 0 ? (
              <FigureLink onClick={() => onShow("needs_fix")}>
                {[
                  attention.refusedCount > 0
                    ? intl.formatMessage(messages.figureFixRefused, {
                        count: attention.refusedCount,
                      })
                    : null,
                  attention.unresolvedCount > 0
                    ? intl.formatMessage(messages.figureFixUnresolved, {
                        count: attention.unresolvedCount,
                      })
                    : null,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </FigureLink>
            ) : (
              <FormattedMessage {...messages.figureFixNone} />
            )
          }
        />
      ) : null}
    </StatGroup>
  );
}
