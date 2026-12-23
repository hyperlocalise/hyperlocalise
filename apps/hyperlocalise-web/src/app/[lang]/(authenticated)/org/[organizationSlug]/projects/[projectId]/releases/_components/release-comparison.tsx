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
import { useState } from "react";
import { ArrowLeftIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Table,
  TableBody,
  TableCell,
  TableGroupRow,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFilter,
} from "@/components/ui/view-toolbar";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import type { OtaHistoryChange, OtaReleaseComparison } from "@/lib/ota/release-history";

import { ReleaseName } from "./distribution-history";
import { isReleasesAccessDenied, type DistributionsScope } from "./distributions-api";
import { releaseDistributionsTabMessages as tabMessages } from "./release-distributions-tab.messages";
import { isReleaseNotFound, useReleaseComparisonQuery } from "./release-history-api";
import { releaseHistoryMessages as messages } from "./release-history.messages";
import { personName } from "./release-person";
import { paginate, type OtaDistributionView } from "./releases-overview-model";
import {
  ReleasesAccessDenied,
  ReleasesEmpty,
  ReleasesLoadError,
  ReleasesLoadingRows,
  ReleasesNoMatches,
  ReleasesPagination,
} from "./releases-states";

const CHANGE_FILTERS = ["all", "added", "updated", "removed"] as const;
type ChangeFilter = (typeof CHANGE_FILTERS)[number];

const CHANGE_FILTER_MESSAGES = {
  all: messages.filterAll,
  added: messages.filterAdded,
  updated: messages.filterUpdated,
  removed: messages.filterRemoved,
} as const satisfies Record<ChangeFilter, MessageDescriptor>;

type ComparisonFilters = {
  change: ChangeFilter;
  locale: string | null;
  exportPath: string | null;
};

const EMPTY_FILTERS: ComparisonFilters = { change: "all", locale: null, exportPath: null };

type Diff = NonNullable<OtaReleaseComparison["diff"]>;

/** One release next to the release apps had before it. */
export function ReleaseComparison({
  scope,
  distribution,
  releaseId,
  onBack,
}: {
  scope: DistributionsScope;
  distribution: OtaDistributionView;
  releaseId: string;
  onBack: () => void;
}) {
  const query = useReleaseComparisonQuery(scope, distribution.id, releaseId);

  let body;
  if (query.isPending) {
    body = <ReleasesLoadingRows />;
  } else if (query.isError) {
    body = isReleasesAccessDenied(query.error) ? (
      <ReleasesAccessDenied />
    ) : isReleaseNotFound(query.error) ? (
      <ReleasesEmpty
        title={<FormattedMessage {...messages.releaseNotFoundTitle} />}
        description={<FormattedMessage {...messages.releaseNotFoundDescription} />}
        action={
          <Button type="button" size="sm" variant="outline" onClick={onBack}>
            <FormattedMessage {...messages.backToHistoryShort} />
          </Button>
        }
      />
    ) : (
      <ReleasesLoadError onRetry={() => void query.refetch()} />
    );
  } else {
    body = <ComparisonBody comparison={query.data} distribution={distribution} />;
  }

  return (
    <Rows tagName="article" spacing="2u" data-testid="release-comparison">
      <Button type="button" size="sm" variant="ghost" className="self-start" onClick={onBack}>
        <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
        <FormattedMessage {...messages.backToHistory} values={{ name: distribution.name }} />
      </Button>
      {body}
    </Rows>
  );
}

function ComparisonBody({
  comparison,
  distribution,
}: {
  comparison: OtaReleaseComparison;
  distribution: OtaDistributionView;
}) {
  const intl = useIntl();
  const { release, previous, diff } = comparison;
  const { manifestUrl } = distribution;
  return (
    <>
      <Row
        tagName="header"
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="start"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <Box display="grid" spacing="0.5u">
          <Title tagName="h2" size="small" weight="regular">
            <ReleaseName release={release} />
          </Title>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage
              {...messages.publishedByLine}
              values={{ name: personName(intl, release.publishedBy) }}
            />
            {" · "}
            <time dateTime={release.releasedAt}>
              {intl.formatDate(release.releasedAt, { dateStyle: "medium", timeStyle: "short" })}
            </time>
            {/* Where an older release was served from is not saved. */}
            {release.isLive ? (
              <>
                {" · "}
                {distribution.destinationName ?? intl.formatMessage(tabMessages.hostedCdn)}
              </>
            ) : null}
          </TypographyP>
        </Box>
        {release.isLive && manifestUrl ? (
          <CopyButton value={manifestUrl}>
            <FormattedMessage {...messages.copyManifestUrl} />
          </CopyButton>
        ) : null}
      </Row>

      <Box
        display="flex"
        flexWrap="wrap"
        alignY="baseline"
        alignX="spaceBetween"
        spacing="1u"
        border="top"
        paddingTop="2u"
      >
        <Title tagName="h3" size="xxsmall" weight="medium">
          {previous ? (
            <FormattedMessage {...messages.comparedWith} values={{ sequence: previous.sequence }} />
          ) : (
            <FormattedMessage {...messages.comparedWithNothing} />
          )}
        </Title>
        {diff ? (
          <TypographyP size="small" tone="subtle">
            {[
              intl.formatMessage(messages.changeCount, {
                count: diff.totals.added + diff.totals.updated + diff.totals.removed,
              }),
              intl.formatMessage(messages.localeCount, {
                count: diff.locales.filter((locale) => locale.changes > 0).length,
              }),
              intl.formatMessage(messages.fileCount, {
                count: diff.files.filter((file) => file.changes > 0).length,
              }),
            ].join(" · ")}
          </TypographyP>
        ) : null}
      </Box>

      {diff ? (
        <ComparisonChanges
          key={release.id}
          diff={diff}
          sequence={release.sequence}
          previousSequence={previous?.sequence ?? null}
        />
      ) : (
        <Alert announce="static" intent="warning">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage {...messages.contentMissingTitle} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage
              {...messages.contentMissingDescription}
              values={{
                releases: intl.formatList(
                  comparison.missingSequences.map((sequence) =>
                    intl.formatMessage(messages.contentMissingRelease, { sequence }),
                  ),
                ),
              }}
            />
          </AlertDescription>
        </Alert>
      )}
    </>
  );
}

function ComparisonChanges({
  diff,
  sequence,
  previousSequence,
}: {
  diff: Diff;
  sequence: number;
  previousSequence: number | null;
}) {
  const intl = useIntl();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const { totals } = diff;
  const counts = { all: totals.added + totals.updated + totals.removed, ...totals };

  function updateFilters(next: Partial<ComparisonFilters>) {
    setFilters((current) => ({ ...current, ...next }));
    setPage(1);
  }

  if (counts.all === 0) {
    return (
      <ReleasesEmpty
        title={<FormattedMessage {...messages.noChangesTitle} />}
        description={<FormattedMessage {...messages.noChangesDescription} />}
      />
    );
  }

  const localeLabel = intl.formatMessage(messages.localeFilter);
  const fileLabel = intl.formatMessage(messages.fileFilter);
  const matches = diff.changes
    .filter(
      (change) =>
        (filters.change === "all" || change.change === filters.change) &&
        (filters.locale === null || change.locale === filters.locale) &&
        (filters.exportPath === null || change.exportPath === filters.exportPath),
    )
    // Stable, so each file keeps its own order and is one group on a page.
    .sort((a, b) => (a.exportPath < b.exportPath ? -1 : a.exportPath > b.exportPath ? 1 : 0));
  const fileCounts = new Map<string, number>();
  for (const change of matches) {
    fileCounts.set(change.exportPath, (fileCounts.get(change.exportPath) ?? 0) + 1);
  }
  const current = paginate(matches, page);
  const groups = new Map<string, OtaHistoryChange[]>();
  for (const change of current.items) {
    groups.set(change.exportPath, [...(groups.get(change.exportPath) ?? []), change]);
  }

  const activeFilters: ViewToolbarActiveFilter<"locale" | "exportPath">[] = [
    ...(filters.locale
      ? [
          {
            id: "locale",
            field: "locale" as const,
            fieldLabel: localeLabel,
            valueLabel: formatLocaleDisplayName(intl, filters.locale),
          },
        ]
      : []),
    ...(filters.exportPath
      ? [
          {
            id: "exportPath",
            field: "exportPath" as const,
            fieldLabel: fileLabel,
            valueLabel: filters.exportPath,
          },
        ]
      : []),
  ];

  return (
    <Rows spacing="1.5u">
      <Box>
        <ViewToolbar className="bg-transparent px-0">
          <ToggleGroup<ChangeFilter>
            size="sm"
            value={[filters.change]}
            aria-label={intl.formatMessage(messages.changeFilterLabel)}
            className="flex-wrap"
            onValueChange={([change]) => {
              if (change) {
                updateFilters({ change });
              }
            }}
          >
            {CHANGE_FILTERS.filter((filter) => counts[filter] > 0).map((filter) => (
              <ToggleGroupItem<ChangeFilter> key={filter} value={filter}>
                <FormattedMessage
                  {...CHANGE_FILTER_MESSAGES[filter]}
                  values={{ count: counts[filter] }}
                />
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <ViewToolbarControls>
            <ViewToolbarFilterMenu<"locale" | "exportPath">
              categories={[
                {
                  id: "locale",
                  label: localeLabel,
                  options: diff.locales
                    .filter((locale) => locale.changes > 0)
                    .map(({ locale }) => ({
                      value: locale,
                      label: formatLocaleDisplayName(intl, locale),
                    })),
                },
                {
                  id: "exportPath",
                  label: fileLabel,
                  options: diff.files
                    .filter((file) => file.changes > 0)
                    .map(({ exportPath }) => ({ value: exportPath, label: exportPath })),
                },
              ]}
              selectedValues={{
                ...(filters.locale ? { locale: [filters.locale] } : {}),
                ...(filters.exportPath ? { exportPath: [filters.exportPath] } : {}),
              }}
              onToggleValue={(field, value) =>
                updateFilters({ [field]: filters[field] === value ? null : value })
              }
              activeCount={activeFilters.length}
              ariaLabel={intl.formatMessage(messages.filterLabel)}
            />
          </ViewToolbarControls>
        </ViewToolbar>
        <ViewToolbarActiveFilters
          className="px-0"
          filters={activeFilters}
          onRemove={(field) => updateFilters({ [field]: null })}
          onClearAll={() => updateFilters({ locale: null, exportPath: null })}
        />
      </Box>

      {diff.previousFormat !== null && diff.previousFormat !== diff.format ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.formatChanged} />
        </TypographyP>
      ) : null}
      {diff.changesTruncated ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.truncated} values={{ count: diff.changes.length }} />
        </TypographyP>
      ) : null}

      {matches.length === 0 ? (
        <ReleasesNoMatches onClear={() => updateFilters(EMPTY_FILTERS)} />
      ) : (
        <Table density="comfortable" layout="fixed" minWidth="large" frame="outline">
          <TableHeader background="muted">
            <TableRow>
              <TableHead width="third">
                <FormattedMessage {...messages.columnKey} />
              </TableHead>
              <TableHead>
                {previousSequence === null ? (
                  <FormattedMessage {...messages.columnBefore} />
                ) : (
                  <FormattedMessage
                    {...messages.releaseName}
                    values={{ sequence: previousSequence }}
                  />
                )}
              </TableHead>
              <TableHead>
                <FormattedMessage {...messages.releaseName} values={{ sequence }} />
              </TableHead>
            </TableRow>
          </TableHeader>
          {[...groups].map(([exportPath, changes]) => (
            <TableBody key={exportPath}>
              <TableGroupRow
                colSpan={3}
                count={
                  <FormattedMessage
                    {...messages.changeCount}
                    values={{ count: fileCounts.get(exportPath) ?? 0 }}
                  />
                }
              >
                <Text tagName="span" font="mono" breakBehavior="all" size="inherit">
                  {exportPath}
                </Text>
              </TableGroupRow>
              {changes.map((change) => (
                <TableRow key={`${change.locale}\0${change.key}`} alignY="top">
                  <TableRowHeader weight="regular">
                    <Text
                      tagName="span"
                      display="block"
                      font="mono"
                      size="xsmall"
                      breakBehavior="all"
                    >
                      {change.key}
                    </Text>
                    <Text tagName="span" size="xsmall" tone="subtle">
                      {formatLocaleDisplayName(intl, change.locale)}
                    </Text>
                  </TableRowHeader>
                  <TableCell>
                    <PublishedValue value={change.before} side="before" />
                  </TableCell>
                  <TableCell>
                    <PublishedValue value={change.after} side="after" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          ))}
        </Table>
      )}
      <ReleasesPagination page={current} onPageChange={setPage} />
    </Rows>
  );
}

function PublishedValue({ value, side }: { value: string | null; side: "before" | "after" }) {
  if (value === null) {
    return (
      <Text tagName="span" tone="subtle" size="inherit">
        <FormattedMessage {...messages.notPublished} />
      </Text>
    );
  }
  return (
    <Box
      tagName="span"
      display="flex"
      spacing="1u"
      borderRadius="standard"
      background={side === "before" ? "critical" : "positive"}
      paddingX="1u"
      paddingY="0.5u"
      textTone={side === "before" ? "critical" : "positive"}
    >
      <Text tagName="span" size="inherit" aria-hidden>
        {side === "before" ? "−" : "+"}
      </Text>
      <VisuallyHidden>
        <FormattedMessage {...(side === "before" ? messages.valueRemoved : messages.valueAdded)} />
      </VisuallyHidden>
      {value === "" ? (
        <Text tagName="span" size="inherit" fontStyle="italic">
          <FormattedMessage {...messages.emptyText} />
        </Text>
      ) : (
        // dir="auto" keeps right-to-left copy readable; pre-wrap shows the copy's own spaces.
        <Text
          tagName="span"
          dir="auto"
          minWidth="0"
          breakBehavior="word"
          preserveWhitespace
          size="inherit"
        >
          {value}
        </Text>
      )}
    </Box>
  );
}
