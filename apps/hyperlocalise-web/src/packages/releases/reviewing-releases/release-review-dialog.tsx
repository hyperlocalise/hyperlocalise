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

import type { ReactElement } from "react";
import { TranslateIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { FormDialog } from "@/components/ui/form-dialog";
import { LanguageFlag } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { PropertyMenu } from "@/components/ui/property-menu";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { getLocaleLabel } from "@/lib/i18n/locales";
import type { ReleaseLoad } from "@/packages/releases/browsing-distributions/release-load";

import { PublishStatus } from "./publishing-releases/publish-status";
import { ReleaseReceiptView } from "./publishing-releases/release-receipt";
import { ReviewBody } from "./reading-changes/review-changes";
import {
  ALL_REVIEW_LOCALES,
  emptiedLocales,
  type PublishPhase,
  type ReleaseReview,
  REVIEW_CHANGE_FILTERS,
  type ReviewChangeFilter,
  type ReviewedString,
  type ReviewFilters,
} from "./release-review";
import { releaseReviewDialogMessages as messages } from "./release-review-dialog.messages";

/** The filters say how much there is of each, so that nobody has to choose one to find out. */
const CHANGE_FILTERS = {
  all: { message: messages.filterAll, count: null, intent: null },
  added: {
    message: messages.filterAdded,
    count: (totals) => totals.added,
    intent: "success",
  },
  updated: {
    message: messages.filterUpdated,
    count: (totals) => totals.updated,
    intent: "info",
  },
  removed: {
    message: messages.filterRemoved,
    count: (totals) => totals.removed,
    intent: "destructive",
  },
  excluded: {
    message: messages.filterExcluded,
    count: (totals) => totals.excludedNeverPublished,
    intent: "warning",
  },
} as const satisfies Record<
  ReviewChangeFilter,
  | { message: MessageDescriptor; count: null; intent: null }
  | {
      message: MessageDescriptor;
      count: (totals: ReleaseReview["totals"]) => number;
      intent: "success" | "info" | "destructive" | "warning";
    }
>;

export type ReleaseReviewDistribution = {
  name: string;
  destinationName: string | null;
};

/** What a release would change, and the button that publishes it. */
export function ReleaseReviewDialog({
  distribution,
  review: reviewLoad,
  phase,
  acknowledged,
  filters,
  canPublish,
  renderEditorLink,
  onAcknowledgedChange,
  onFiltersChange,
  onPublish,
  onCheckStatus,
  onClose,
}: {
  distribution: ReleaseReviewDistribution;
  /** What a release would change. Compare afresh each time the dialog opens. */
  review: ReleaseLoad<ReleaseReview> & { isFetching: boolean };
  /** Where the publish stands. */
  phase: PublishPhase;
  /** Whether the reviewer said that a language may end up empty in this review. */
  acknowledged: boolean;
  filters: ReviewFilters;
  canPublish: boolean;
  /** Opens a string where it can be translated. */
  renderEditorLink: (place: ReviewedString) => ReactElement;
  onAcknowledgedChange: (acknowledged: boolean) => void;
  onFiltersChange: (filters: ReviewFilters) => void;
  onPublish: (review: ReleaseReview) => void;
  /** Asks which release is live, after an answer that never came back. */
  onCheckStatus: (previewId: string) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const review = reviewLoad.data;
  const emptied = review ? emptiedLocales(review) : [];
  const busy = phase.kind === "publishing" || phase.kind === "checking";
  const canSubmit =
    canPublish &&
    review !== undefined &&
    review.blockers.length === 0 &&
    (emptied.length === 0 || acknowledged) &&
    !busy &&
    phase.kind !== "unconfirmed" &&
    !reviewLoad.isFetching;
  const destinationLabel =
    distribution.destinationName ?? intl.formatMessage(messages.customDestination);

  const isPublished = phase.kind === "published";
  const isUnconfirmed = phase.kind === "unconfirmed";

  return (
    <FormDialog
      open
      size="5xl"
      onOpenChange={(open) => {
        // Keep the dialog while a publish is unsettled, so its outcome has somewhere to show.
        if (!open && !busy) {
          onClose();
        }
      }}
      title={<FormattedMessage {...messages.title} values={{ name: distribution.name }} />}
      description={
        review?.baseline ? (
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
        )
      }
      showDescription
      top={
        review && !isPublished ? (
          <ReviewToolbar review={review} filters={filters} onFiltersChange={onFiltersChange} />
        ) : undefined
      }
      progress={busy ? <PublishStatus phase={phase} destination={destinationLabel} /> : undefined}
      failure={
        phase.kind === "failed" || phase.kind === "stale" || isUnconfirmed ? (
          <PublishStatus phase={phase} destination={destinationLabel} />
        ) : undefined
      }
      warning={
        review && !isPublished && review.totals.lostApproval > 0 ? (
          <FormattedMessage
            {...messages.lostApprovalWarning}
            values={{ count: review.totals.lostApproval }}
          />
        ) : undefined
      }
      note={
        review && !isPublished && !busy ? (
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
        ) : undefined
      }
      closeOnly={
        isPublished ? (
          <FormattedMessage {...messages.done} />
        ) : canPublish ? undefined : (
          <FormattedMessage {...messages.close} />
        )
      }
      submitLabel={
        busy ? (
          <FormattedMessage {...messages.publishing} />
        ) : isUnconfirmed ? (
          <FormattedMessage {...messages.checkStatus} />
        ) : phase.kind === "failed" ? (
          <FormattedMessage {...messages.publishAgain} />
        ) : (
          <FormattedMessage
            {...messages.publish}
            values={{ count: review?.totals.publishedEntries ?? 0 }}
          />
        )
      }
      submitDisabled={!canSubmit && !isUnconfirmed && !busy}
      pending={busy}
      onSubmit={() => {
        if (phase.kind === "unconfirmed") onCheckStatus(phase.previewId);
        else if (review) onPublish(review);
      }}
    >
      {phase.kind === "published" ? (
        <ReleaseReceiptView
          receipt={phase.receipt}
          cachePurge={phase.cachePurge}
          alreadyPublished={phase.alreadyPublished}
        />
      ) : reviewLoad.isPending ? (
        <Box display="grid" spacing="1u" aria-busy="true">
          <Skeleton height={8} width="full" />
          <Skeleton height={24} width="full" />
          <Skeleton height={24} width="full" />
        </Box>
      ) : reviewLoad.isError || !reviewLoad.data ? (
        <LoadError
          title={<FormattedMessage {...messages.loadFailed} />}
          description={reviewLoad.error?.message}
          onRetry={() => void reviewLoad.refetch()}
        />
      ) : (
        <Rows spacing="2u">
          <ReviewBody
            review={reviewLoad.data}
            filters={filters}
            renderEditorLink={renderEditorLink}
            acknowledged={acknowledged}
            onAcknowledgedChange={onAcknowledgedChange}
            onFiltersChange={onFiltersChange}
          />
        </Rows>
      )}
    </FormDialog>
  );
}

/** Which changes the list shows. The release publishes everything, whatever is chosen here. */
function ReviewToolbar({
  review,
  filters,
  onFiltersChange,
}: {
  review: ReleaseReview;
  filters: ReviewFilters;
  onFiltersChange: (filters: ReviewFilters) => void;
}) {
  const intl = useIntl();
  const chosen = review.locales.find((locale) => locale.locale === filters.locale);
  const allLocales = intl.formatMessage(messages.allLocales);

  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      <ToggleGroup<ReviewChangeFilter>
        size="sm"
        value={[filters.change]}
        aria-label={intl.formatMessage(messages.changeFilterLabel)}
        onValueChange={(next) => {
          const [choice] = next;
          if (choice) {
            onFiltersChange({ ...filters, change: choice });
          }
        }}
      >
        {REVIEW_CHANGE_FILTERS.map((filter) => {
          const { message, count, intent } = CHANGE_FILTERS[filter];
          return (
            <ToggleGroupItem<ReviewChangeFilter> key={filter} value={filter}>
              <FormattedMessage {...message} />
              {count ? (
                <>
                  {" "}
                  <Badge
                    intent={count(review.totals) > 0 ? intent : "neutral"}
                    appearance="muted"
                    size="sm"
                  >
                    {intl.formatNumber(count(review.totals))}
                  </Badge>
                </>
              ) : null}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
      <PropertyMenu
        showCaret
        width="lg"
        name={intl.formatMessage(messages.localeFilterLabel)}
        icon={chosen ? <LanguageFlag locale={chosen.locale} /> : <TranslateIcon />}
        value={chosen?.locale ?? allLocales}
        searchPlaceholder={intl.formatMessage(messages.searchLocales)}
        firstNumber={0}
        groups={[
          {
            id: "all",
            options: [
              {
                value: ALL_REVIEW_LOCALES,
                label: allLocales,
                icon: <TranslateIcon className="size-4" />,
                checked: !chosen,
                onSelect: () => onFiltersChange({ ...filters, locale: ALL_REVIEW_LOCALES }),
              },
            ],
          },
          {
            id: "locales",
            options: review.locales.map((locale) => ({
              value: locale.locale,
              label: getLocaleLabel(locale.locale),
              keywords: [locale.locale],
              icon: <LanguageFlag locale={locale.locale} />,
              description: locale.isSource
                ? intl.formatMessage(messages.sourceLocale, { locale: locale.locale })
                : locale.locale,
              detail: intl.formatMessage(messages.localeChanges, {
                count: locale.added + locale.updated + locale.removed,
              }),
              checked: locale === chosen,
              onSelect: () => onFiltersChange({ ...filters, locale: locale.locale }),
            })),
          },
        ]}
      />
      <SearchField
        size="compact"
        width="small"
        value={filters.query}
        onValueChange={(query) => onFiltersChange({ ...filters, query })}
        // Enter in a form submits it, and searching must never publish.
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
        label={intl.formatMessage(messages.searchLabel)}
        placeholder={intl.formatMessage(messages.searchPlaceholder)}
      />
    </Row>
  );
}
