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
import { ArrowLeftIcon, CopyIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TypographyP } from "@/components/ui/typography";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFilter,
} from "@/components/ui/view-toolbar";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import type { OtaHistoryChange, OtaReleaseComparison } from "@/lib/ota/release-history";
import { cn } from "@/lib/primitives/cn";

import { copyToClipboard } from "./copyable-value";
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
    <article className="flex flex-col gap-4" data-testid="release-comparison">
      <Button type="button" size="sm" variant="ghost" className="self-start" onClick={onBack}>
        <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
        <FormattedMessage {...messages.backToHistory} values={{ name: distribution.name }} />
      </Button>
      {body}
    </article>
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
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="text-lg">
            <ReleaseName release={release} />
          </h2>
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
        </div>
        {release.isLive && manifestUrl ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void copyToClipboard(intl, manifestUrl)}
          >
            <CopyIcon data-icon="inline-start" />
            <FormattedMessage {...messages.copyManifestUrl} />
          </Button>
        ) : null}
      </header>

      <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-4">
        <h3 className="text-sm font-medium">
          {previous ? (
            <FormattedMessage {...messages.comparedWith} values={{ sequence: previous.sequence }} />
          ) : (
            <FormattedMessage {...messages.comparedWithNothing} />
          )}
        </h3>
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
      </div>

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
    <div className="flex flex-col gap-3">
      <div>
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
      </div>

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
        <div className="overflow-x-auto rounded-xl ring-1 ring-border">
          <table className="w-full min-w-[40rem] table-fixed text-start text-sm">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th scope="col" className="w-1/3 px-4 py-2.5 text-start font-medium">
                  <FormattedMessage {...messages.columnKey} />
                </th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">
                  {previousSequence === null ? (
                    <FormattedMessage {...messages.columnBefore} />
                  ) : (
                    <FormattedMessage
                      {...messages.releaseName}
                      values={{ sequence: previousSequence }}
                    />
                  )}
                </th>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">
                  <FormattedMessage {...messages.releaseName} values={{ sequence }} />
                </th>
              </tr>
            </thead>
            {[...groups].map(([exportPath, changes]) => (
              <tbody key={exportPath}>
                <tr className="border-t border-border bg-muted/30">
                  <th scope="rowgroup" colSpan={3} className="px-4 py-2 text-start font-medium">
                    <span className="font-mono text-xs break-all">{exportPath}</span>{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      <FormattedMessage
                        {...messages.changeCount}
                        values={{ count: fileCounts.get(exportPath) ?? 0 }}
                      />
                    </span>
                  </th>
                </tr>
                {changes.map((change) => (
                  <tr
                    key={`${change.locale}\0${change.key}`}
                    className="border-t border-border align-top"
                  >
                    <th scope="row" className="px-4 py-3 text-start font-normal">
                      <span className="block font-mono text-xs break-all">{change.key}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatLocaleDisplayName(intl, change.locale)}
                      </span>
                    </th>
                    <td className="px-4 py-3">
                      <PublishedValue value={change.before} side="before" />
                    </td>
                    <td className="px-4 py-3">
                      <PublishedValue value={change.after} side="after" />
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <ReleasesPagination page={current} onPageChange={setPage} />
    </div>
  );
}

function PublishedValue({ value, side }: { value: string | null; side: "before" | "after" }) {
  if (value === null) {
    return (
      <span className="text-muted-foreground">
        <FormattedMessage {...messages.notPublished} />
      </span>
    );
  }
  return (
    <span
      className={cn(
        "flex gap-2 rounded-md px-2 py-1",
        side === "before"
          ? "bg-destructive-muted text-destructive"
          : "bg-success-muted text-success",
      )}
    >
      <span aria-hidden>{side === "before" ? "−" : "+"}</span>
      <span className="sr-only">
        <FormattedMessage {...(side === "before" ? messages.valueRemoved : messages.valueAdded)} />
      </span>
      {value === "" ? (
        <span className="italic">
          <FormattedMessage {...messages.emptyText} />
        </span>
      ) : (
        // dir="auto" keeps right-to-left copy readable; pre-wrap shows the copy's own spaces.
        <span dir="auto" className="min-w-0 break-words whitespace-pre-wrap">
          {value}
        </span>
      )}
    </span>
  );
}
