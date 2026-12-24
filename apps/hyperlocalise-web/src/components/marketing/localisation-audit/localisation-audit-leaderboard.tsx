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
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, TypographyH2, TypographyP } from "@/components/ui/typography";
import { leaderboardScoreTone } from "@/lib/localisation-audit/score-tone";
import { LOCALISATION_AUDIT_LEADERBOARD_PAGE_SIZE } from "@/lib/localisation-audit/types";
import { cn } from "@/lib/primitives/cn";

import { getLocalisationAuditPageCopy } from "./localisation-audit-page-content";
import { LocalisationAuditSiteMark } from "./localisation-audit-site-mark";

type LocalisationAuditLeaderboardEntry = {
  rank: number;
  domainKey: string;
  domainSlug: string;
  score: number;
  companyName: string | null;
  logoUrl: string | null;
};

type LocalisationAuditLeaderboardProps = {
  locale: string;
  entries: LocalisationAuditLeaderboardEntry[];
};

const LEADERBOARD_GRID =
  "grid grid-cols-[1.75rem_minmax(0,11rem)_minmax(4.5rem,1fr)_2.75rem] items-center gap-x-3 sm:grid-cols-[2.25rem_minmax(12rem,18rem)_minmax(8rem,1fr)_3.5rem] sm:gap-x-5";

const SCORE_TICKS = [0, 25, 50, 75, 100] as const;
/** The score column is about 72px wide on phones, so only 0, 50 and 100 fit there. */
const WIDE_ONLY_SCORE_TICKS: readonly number[] = [25, 75];

function scoreBarClass(score: number) {
  const tone = leaderboardScoreTone(score);
  if (tone === "safe") return "bg-success-solid";
  if (tone === "watch") return "bg-warning-solid";
  return "bg-destructive-solid";
}

function scoreTextClass(score: number) {
  const tone = leaderboardScoreTone(score);
  if (tone === "safe") return "text-success";
  if (tone === "watch") return "text-warning";
  return "text-destructive";
}

function siteLabel(entry: LocalisationAuditLeaderboardEntry) {
  return entry.companyName ?? entry.domainKey;
}

export function LocalisationAuditLeaderboard({
  locale,
  entries,
}: LocalisationAuditLeaderboardProps) {
  const copy = getLocalisationAuditPageCopy(locale);
  const [visibleCount, setVisibleCount] = useState(LOCALISATION_AUDIT_LEADERBOARD_PAGE_SIZE);
  const hasMore = entries.length > visibleCount;

  if (entries.length === 0) {
    return (
      <section
        id="leaderboard"
        className="flex flex-col gap-4 scroll-mt-24 border-t border-border px-5 py-16 sm:px-8 lg:px-10"
      >
        <TypographyH2 className="pb-0">{copy.leaderboardHeading}</TypographyH2>
        <TypographyP maxWidth="42rem" tone="subtle">
          {copy.leaderboardEmpty}
        </TypographyP>
      </section>
    );
  }

  return (
    <section
      id="leaderboard"
      className="scroll-mt-24 border-t border-border px-5 py-16 sm:px-8 lg:px-10"
    >
      <TypographyH2 className="pb-0">{copy.leaderboardHeading}</TypographyH2>
      <Box paddingTop="2u">
        <TypographyP maxWidth="42rem" tone="subtle">
          {copy.leaderboardSubcopy}
        </TypographyP>
      </Box>

      <div className="mt-10">
        <div
          className={cn(
            LEADERBOARD_GRID,
            "border-b border-border pb-3 text-xs font-medium text-muted-foreground uppercase",
          )}
        >
          <span className="col-span-2">{copy.leaderboardSiteColumn}</span>
          <span className="col-start-3 col-span-2">{copy.leaderboardScoreColumn}</span>
        </div>

        <ol className="divide-y divide-border">
          {/* Every row stays in the HTML so crawlers can follow each audit link; rows past
              the current page are only hidden until "Show more". */}
          {entries.map((entry, index) => (
            <li key={entry.domainSlug} hidden={index >= visibleCount}>
              <Link
                href={`/${locale}/localisation-audit/${entry.domainSlug}`}
                className={cn(
                  LEADERBOARD_GRID,
                  "py-3.5 transition-colors hover:bg-muted/40 sm:py-4",
                )}
              >
                <Text tagName="span" size="small" numeric="tabular" tone="subtle">
                  #{entry.rank}
                </Text>
                <Row tagName="span" spacing="1.5u" alignY="center" width="auto" minWidth="0">
                  <LocalisationAuditSiteMark
                    domainKey={entry.domainKey}
                    companyName={entry.companyName}
                    logoUrl={entry.logoUrl}
                  />
                  <Box tagName="span" minWidth="0">
                    <Text
                      tagName="span"
                      display="block"
                      lineClamp={1}
                      weight="medium"
                      size="inherit"
                    >
                      {siteLabel(entry)}
                    </Text>
                    {entry.companyName ? (
                      <Text
                        tagName="span"
                        display="block"
                        lineClamp={1}
                        size="xsmall"
                        tone="subtle"
                      >
                        {entry.domainKey}
                      </Text>
                    ) : null}
                  </Box>
                </Row>
                <Box tagName="span" minWidth="0">
                  <span
                    className="relative block h-3 overflow-hidden rounded-sm bg-muted"
                    role="meter"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={entry.score}
                    aria-label={copy.leaderboardScoreLabel({ score: entry.score })}
                  >
                    <span
                      className={cn(
                        "block h-full w-full origin-left rounded-sm",
                        scoreBarClass(entry.score),
                      )}
                      style={{
                        transform: `scaleX(${Math.min(Math.max(entry.score, 0), 100) / 100})`,
                      }}
                    />
                  </span>
                </Box>
                <span
                  className={cn(
                    "text-end text-sm font-semibold tabular-nums",
                    scoreTextClass(entry.score),
                  )}
                >
                  {entry.score}
                </span>
              </Link>
            </li>
          ))}
        </ol>

        <div className={cn(LEADERBOARD_GRID, "pt-2")} aria-hidden>
          <div className="col-start-3 flex justify-between text-xs tabular-nums text-muted-foreground">
            {SCORE_TICKS.map((tick) => (
              <span
                key={tick}
                className={WIDE_ONLY_SCORE_TICKS.includes(tick) ? "max-sm:hidden" : undefined}
              >
                {tick}
              </span>
            ))}
          </div>
        </div>

        {hasMore ? (
          <div className="mt-6 flex justify-center">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setVisibleCount((count) => count + LOCALISATION_AUDIT_LEADERBOARD_PAGE_SIZE)
              }
            >
              {copy.leaderboardShowMore}
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
