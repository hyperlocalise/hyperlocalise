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
import Link from "next/link";
import { ArrowSquareOutIcon, FlaskIcon, WarningIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TypographyP } from "@/components/ui/typography";
import { apiClient } from "@/lib/api-client-instance";
import { buildProjectSourceFileContentEditorHref } from "@/lib/projects/project-file-content-editor-routing";

import { releaseReviewDialogMessages as messages } from "./release-review-dialog.messages";
import {
  ALL_REVIEW_LOCALES,
  EMPTY_REVIEW_FILTERS,
  REVIEW_CHANGE_FILTERS,
  emptiedLocales,
  groupReviewRows,
  isWhitespaceOnlyChange,
  type ReleaseReview,
  type ReleaseReviewChange,
  type ReleaseReviewExclusion,
  type ReviewChangeFilter,
  type ReviewFilters,
} from "./release-review-model";

const CHANGE_FILTER_MESSAGES = {
  all: messages.filterAll,
  added: messages.filterAdded,
  updated: messages.filterUpdated,
  removed: messages.filterRemoved,
  excluded: messages.filterExcluded,
} as const satisfies Record<ReviewChangeFilter, MessageDescriptor>;

const CHANGE_BADGES = {
  added: { message: messages.badgeAdded, intent: "success" },
  updated: { message: messages.badgeUpdated, intent: "info" },
  removed: { message: messages.badgeRemoved, intent: "destructive" },
} as const satisfies Record<
  ReleaseReviewChange["change"],
  { message: MessageDescriptor; intent: "success" | "info" | "destructive" }
>;

const REMOVAL_REASON_MESSAGES = {
  lost_approval: messages.reasonLostApproval,
  key_removed: messages.reasonKeyRemoved,
  file_removed: messages.reasonFileRemoved,
  locale_removed: messages.reasonLocaleRemoved,
} as const satisfies Record<NonNullable<ReleaseReviewChange["removalReason"]>, MessageDescriptor>;

const EXCLUSION_REASON_MESSAGES = {
  untranslated: messages.reasonUntranslated,
  not_approved: messages.reasonNotApproved,
  source_outdated: messages.reasonSourceOutdated,
} as const satisfies Record<ReleaseReviewExclusion["reason"], MessageDescriptor>;

const BLOCKER_MESSAGES = {
  no_selection: messages.blockedNoSelection,
  no_changes: messages.blockedNoChanges,
  empty_release: messages.blockedEmpty,
} as const satisfies Record<ReleaseReview["blockers"][number], MessageDescriptor>;

function distributionsApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"]["ota-distributions"];
}

export function releaseReviewQueryKey(
  organizationSlug: string,
  projectId: string,
  distributionId: string,
) {
  return ["ota-distribution-review", organizationSlug, projectId, distributionId];
}

async function readErrorBody(response: Response) {
  return (await response.json().catch(() => null)) as {
    error?: string;
    message?: string;
  } | null;
}

/** A failed publish the dialog can tell apart: stale content reloads the comparison. */
class ReleasePublishFailure extends Error {
  constructor(
    message: string,
    readonly code: string | null,
  ) {
    super(message);
    this.name = "ReleasePublishFailure";
  }
}

export type ReleaseReviewDistribution = {
  id: string;
  name: string;
  branchName: string;
};

export function ReleaseReviewDialog({
  organizationSlug,
  projectId,
  distribution,
  filters,
  canPublish,
  onFiltersChange,
  onClose,
  onPublished,
  fallbackErrorMessage,
}: {
  organizationSlug: string;
  projectId: string;
  distribution: ReleaseReviewDistribution;
  filters: ReviewFilters;
  canPublish: boolean;
  onFiltersChange: (filters: ReviewFilters) => void;
  onClose: () => void;
  /** Called with the release response after a successful publish. */
  onPublished: (response: Response) => Promise<void>;
  fallbackErrorMessage: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [acknowledgedPreviewId, setAcknowledgedPreviewId] = useState<string | null>(null);
  const param = { organizationSlug, projectId, distributionId: distribution.id };
  const queryKey = releaseReviewQueryKey(organizationSlug, projectId, distribution.id);

  const reviewQuery = useQuery({
    queryKey,
    // A review is a snapshot of changing content: always compare afresh when it opens.
    staleTime: 0,
    queryFn: async (): Promise<ReleaseReview> => {
      const response = await distributionsApi()[":distributionId"].review.$get({ param });
      if (!response.ok) {
        const body = await readErrorBody(response);
        throw new Error(body?.message ?? intl.formatMessage(messages.loadFailed));
      }
      const body = (await response.json()) as { review: ReleaseReview };
      return body.review;
    },
  });

  const review = reviewQuery.data;
  const emptied = review ? emptiedLocales(review) : [];
  const acknowledged = review !== undefined && acknowledgedPreviewId === review.previewId;

  const publish = useMutation({
    mutationFn: async (current: ReleaseReview) => {
      const response = await distributionsApi()[":distributionId"].release.$post({
        param,
        json: {
          previewId: current.previewId,
          acknowledgeEmptiedLocales: emptiedLocales(current).length > 0 ? acknowledged : undefined,
        },
      });
      if (!response.ok) {
        const body = await readErrorBody(response);
        throw new ReleasePublishFailure(body?.message ?? fallbackErrorMessage, body?.error ?? null);
      }
      return response;
    },
    onSuccess: async (response) => {
      await onPublished(response);
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: async (error) => {
      if (error instanceof ReleasePublishFailure && error.code === "preview_stale") {
        toast.warning(intl.formatMessage(messages.staleToast));
        await reviewQuery.refetch();
        return;
      }
      toast.error(error.message);
    },
  });

  const canSubmit =
    canPublish &&
    review !== undefined &&
    review.blockers.length === 0 &&
    (emptied.length === 0 || acknowledged) &&
    !publish.isPending &&
    !reviewQuery.isFetching;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent
        className="flex max-h-[90vh] flex-col gap-4 overflow-hidden sm:max-w-5xl"
        data-testid="release-review-dialog"
      >
        <DialogHeader>
          <DialogTitle className="break-words">
            <FormattedMessage {...messages.title} values={{ name: distribution.name }} />
          </DialogTitle>
          <DialogDescription>
            {review?.baseline ? (
              <FormattedMessage
                {...messages.comparedWithLive}
                values={{
                  sequence: review.baseline.sequence,
                  releasedAt: intl.formatDate(review.baseline.releasedAt, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }),
                }}
              />
            ) : review ? (
              <FormattedMessage {...messages.firstRelease} />
            ) : (
              <FormattedMessage {...messages.loading} />
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-6 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6">
          {reviewQuery.isPending ? (
            <div className="grid gap-2" aria-busy="true">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : reviewQuery.isError ? (
            <Alert announce="urgent" intent="destructive">
              <AlertTitle>
                <FormattedMessage {...messages.loadFailed} />
              </AlertTitle>
              <AlertDescription className="flex flex-col items-start gap-2">
                {reviewQuery.error.message}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void reviewQuery.refetch()}
                >
                  <FormattedMessage {...messages.retry} />
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <ReviewBody
              review={reviewQuery.data}
              filters={filters}
              organizationSlug={organizationSlug}
              projectId={projectId}
              branchName={distribution.branchName}
              acknowledged={acknowledged}
              onAcknowledgedChange={(checked) =>
                setAcknowledgedPreviewId(checked ? reviewQuery.data.previewId : null)
              }
              onFiltersChange={onFiltersChange}
            />
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          {canPublish ? (
            <Button
              type="button"
              disabled={!canSubmit}
              onClick={() => {
                if (review) {
                  publish.mutate(review);
                }
              }}
            >
              <FormattedMessage
                {...messages.publish}
                values={{ count: review?.totals.publishedEntries ?? 0 }}
              />
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReviewBody({
  review,
  filters,
  organizationSlug,
  projectId,
  branchName,
  acknowledged,
  onAcknowledgedChange,
  onFiltersChange,
}: {
  review: ReleaseReview;
  filters: ReviewFilters;
  organizationSlug: string;
  projectId: string;
  branchName: string;
  acknowledged: boolean;
  onAcknowledgedChange: (checked: boolean) => void;
  onFiltersChange: (filters: ReviewFilters) => void;
}) {
  const intl = useIntl();
  const emptied = emptiedLocales(review);
  const emptyNotEmptied = review.locales
    .filter((locale) => locale.empty && !locale.emptied)
    .map((locale) => locale.locale);
  const groups = groupReviewRows(review, filters);
  const listFormat = (values: string[]) => intl.formatList(values, { type: "conjunction" });
  const localeSummary = review.locales.find((locale) => locale.locale === filters.locale);

  function localeLabel(locale: ReleaseReview["locales"][number]) {
    return intl.formatMessage(messages.localeOption, {
      locale: locale.isSource
        ? intl.formatMessage(messages.sourceLocale, { locale: locale.locale })
        : locale.locale,
      count: locale.added + locale.updated + locale.removed,
    });
  }

  return (
    <>
      {/* Totals stay unfiltered: the release publishes everything, whatever the filters show. */}
      <ul
        aria-label={intl.formatMessage(messages.summaryLabel)}
        className="flex flex-wrap items-center gap-2 text-sm"
      >
        <li className="font-medium">
          <FormattedMessage
            {...messages.summaryPublishes}
            values={{
              strings: intl.formatMessage(messages.summaryStrings, {
                count: review.totals.publishedEntries,
              }),
              files: intl.formatMessage(messages.summaryFiles, {
                count: review.totals.publishedFiles,
              }),
            }}
          />
        </li>
        <li>
          <Badge intent="success" appearance="muted">
            <FormattedMessage {...messages.summaryAdded} values={{ count: review.totals.added }} />
          </Badge>
        </li>
        <li>
          <Badge intent="info" appearance="muted">
            <FormattedMessage
              {...messages.summaryUpdated}
              values={{ count: review.totals.updated }}
            />
          </Badge>
        </li>
        <li>
          <Badge intent="destructive" appearance="muted">
            <FormattedMessage
              {...messages.summaryRemoved}
              values={{ count: review.totals.removed }}
            />
          </Badge>
        </li>
        {review.totals.lostApproval > 0 ? (
          <li>
            <Badge intent="warning" appearance="muted">
              <FormattedMessage
                {...messages.summaryLostApproval}
                values={{ count: review.totals.lostApproval }}
              />
            </Badge>
          </li>
        ) : null}
        {review.totals.excludedNeverPublished > 0 ? (
          <li>
            <Badge variant="outline">
              <FormattedMessage
                {...messages.summaryExcluded}
                values={{ count: review.totals.excludedNeverPublished }}
              />
            </Badge>
          </li>
        ) : null}
      </ul>

      {review.blockers.length > 0 ? (
        <Alert announce="static" intent="neutral">
          <AlertTitle>
            <FormattedMessage {...messages.blockedTitle} />
          </AlertTitle>
          <AlertDescription>
            {review.blockers.map((blocker) => (
              <p key={blocker}>
                <FormattedMessage {...BLOCKER_MESSAGES[blocker]} />
              </p>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}

      {emptied.length > 0 && review.blockers.length === 0 ? (
        <Alert announce="static" intent="destructive">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage
              {...messages.emptiedTitle}
              values={{ locales: listFormat(emptied) }}
            />
          </AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            <FormattedMessage {...messages.emptiedDescription} />
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={acknowledged}
                onCheckedChange={(checked) => onAcknowledgedChange(checked === true)}
              />
              <FormattedMessage {...messages.emptiedAcknowledge} />
            </label>
          </AlertDescription>
        </Alert>
      ) : null}

      {emptyNotEmptied.length > 0 && review.blockers.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage
            {...messages.emptyLocalesNote}
            values={{ locales: listFormat(emptyNotEmptied) }}
          />
        </TypographyP>
      ) : null}

      {review.experiments.length > 0 ? (
        <Alert announce="static" intent="warning">
          <FlaskIcon />
          <AlertTitle>
            <FormattedMessage {...messages.experimentsTitle} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage
              {...messages.experimentsDescription}
              values={{
                variants: listFormat(
                  review.experiments.map((experiment) =>
                    intl.formatMessage(messages.experimentVariant, {
                      experiment: experiment.name,
                      variant: experiment.variantKey,
                    }),
                  ),
                ),
              }}
            />
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={filters.locale}
          onValueChange={(value) =>
            onFiltersChange({ ...filters, locale: value ? String(value) : ALL_REVIEW_LOCALES })
          }
        >
          <SelectTrigger size="sm" aria-label={intl.formatMessage(messages.localeFilterLabel)}>
            <SelectValue>
              {localeSummary ? localeLabel(localeSummary) : intl.formatMessage(messages.allLocales)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_REVIEW_LOCALES}>
              <FormattedMessage {...messages.allLocales} />
            </SelectItem>
            {review.locales.map((locale) => (
              <SelectItem key={locale.locale} value={locale.locale}>
                {localeLabel(locale)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <ToggleGroup<ReviewChangeFilter>
          size="sm"
          value={[filters.change]}
          aria-label={intl.formatMessage(messages.changeFilterLabel)}
          className="flex-wrap"
          onValueChange={(next) => {
            const [choice] = next;
            if (choice) {
              onFiltersChange({ ...filters, change: choice });
            }
          }}
        >
          {REVIEW_CHANGE_FILTERS.map((filter) => (
            <ToggleGroupItem<ReviewChangeFilter> key={filter} value={filter}>
              <FormattedMessage {...CHANGE_FILTER_MESSAGES[filter]} />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Input
          type="search"
          className="h-7 w-full rounded-full text-xs sm:w-56"
          value={filters.query}
          aria-label={intl.formatMessage(messages.searchLabel)}
          placeholder={intl.formatMessage(messages.searchPlaceholder)}
          onChange={(event) => onFiltersChange({ ...filters, query: event.target.value })}
        />
      </div>

      {(filters.change === "excluded" ? review.exclusionsTruncated : review.changesTruncated) ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage
            {...messages.truncated}
            values={{
              count:
                filters.change === "excluded" ? review.exclusions.length : review.changes.length,
            }}
          />
        </TypographyP>
      ) : null}

      {groups.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-4">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.noMatches} />
          </TypographyP>
          {filters !== EMPTY_REVIEW_FILTERS ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onFiltersChange(EMPTY_REVIEW_FILTERS)}
            >
              <FormattedMessage {...messages.clearFilters} />
            </Button>
          ) : null}
        </div>
      ) : (
        groups.map((group) => (
          <section
            key={group.exportPath}
            className="flex flex-col gap-2"
            aria-label={group.sourcePath ?? group.exportPath}
          >
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-mono text-xs font-medium break-all">
                {group.sourcePath ?? group.exportPath}
              </h3>
              {group.sourcePath === null ? (
                <Badge variant="outline">
                  <FormattedMessage {...messages.fileRemoved} />
                </Badge>
              ) : null}
            </div>
            <ul className="flex flex-col divide-y rounded-lg border">
              {group.rows.map((row) => {
                const editorHref = (locale: string, keyId: string | null) =>
                  group.sourcePath
                    ? `${buildProjectSourceFileContentEditorHref(
                        organizationSlug,
                        projectId,
                        group.sourcePath,
                        locale,
                        branchName,
                      )}${keyId ? `&segment=${encodeURIComponent(keyId)}` : ""}`
                    : null;
                return row.kind === "change" ? (
                  <ChangeRow
                    key={row.id}
                    change={row.change}
                    editorHref={editorHref(row.change.locale, row.change.keyId)}
                  />
                ) : (
                  <ExclusionRow
                    key={row.id}
                    exclusion={row.exclusion}
                    editorHref={editorHref(row.exclusion.locale, row.exclusion.keyId)}
                  />
                );
              })}
            </ul>
          </section>
        ))
      )}
    </>
  );
}

function RowHeader({
  keyName,
  locale,
  editorHref,
  children,
}: {
  keyName: string;
  locale: string;
  editorHref: string | null;
  children: React.ReactNode;
}) {
  const intl = useIntl();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <span className="min-w-0 font-mono text-xs break-all">{keyName}</span>
      <Badge variant="outline">{locale}</Badge>
      {children}
      {editorHref ? (
        <Button
          size="icon-sm"
          variant="ghost"
          className="ms-auto"
          nativeButton={false}
          aria-label={intl.formatMessage(messages.openInEditor, { key: keyName })}
          render={<Link href={editorHref} />}
        >
          <ArrowSquareOutIcon />
        </Button>
      ) : null}
    </div>
  );
}

function ValueCell({ label, value }: { label: MessageDescriptor; value: string | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-muted-foreground">
        <FormattedMessage {...label} />
      </span>
      {value === null ? (
        <span className="text-xs text-muted-foreground italic">
          <FormattedMessage {...messages.emptyValue} />
        </span>
      ) : (
        // dir="auto" keeps right-to-left copy readable; pre-wrap shows the copy's own spaces.
        <span
          dir="auto"
          className="rounded-md bg-muted/50 px-2 py-1 text-sm break-words whitespace-pre-wrap"
        >
          {value}
        </span>
      )}
    </div>
  );
}

function ChangeRow({
  change,
  editorHref,
}: {
  change: ReleaseReviewChange;
  editorHref: string | null;
}) {
  const badge = CHANGE_BADGES[change.change];
  return (
    <li className="flex flex-col gap-2 p-3">
      <RowHeader keyName={change.key} locale={change.locale} editorHref={editorHref}>
        <Badge intent={badge.intent} appearance="muted">
          <FormattedMessage {...badge.message} />
        </Badge>
        {change.removalReason ? (
          <Badge
            intent={change.removalReason === "lost_approval" ? "warning" : "neutral"}
            appearance="muted"
          >
            <FormattedMessage {...REMOVAL_REASON_MESSAGES[change.removalReason]} />
            {change.exclusionReason ? (
              <>
                {" · "}
                <FormattedMessage {...EXCLUSION_REASON_MESSAGES[change.exclusionReason]} />
              </>
            ) : null}
          </Badge>
        ) : null}
        {isWhitespaceOnlyChange(change) ? (
          <Badge variant="outline">
            <FormattedMessage {...messages.whitespaceOnly} />
          </Badge>
        ) : null}
      </RowHeader>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        <ValueCell label={messages.columnLive} value={change.before} />
        <ValueCell label={messages.columnProposed} value={change.after} />
      </div>
    </li>
  );
}

function ExclusionRow({
  exclusion,
  editorHref,
}: {
  exclusion: ReleaseReviewExclusion;
  editorHref: string | null;
}) {
  return (
    <li className="flex flex-col gap-2 p-3">
      <RowHeader keyName={exclusion.key} locale={exclusion.locale} editorHref={editorHref}>
        <Badge variant="outline">
          <FormattedMessage {...messages.badgeExcluded} />
        </Badge>
        <Badge intent="neutral" appearance="muted">
          <FormattedMessage {...EXCLUSION_REASON_MESSAGES[exclusion.reason]} />
        </Badge>
      </RowHeader>
    </li>
  );
}
