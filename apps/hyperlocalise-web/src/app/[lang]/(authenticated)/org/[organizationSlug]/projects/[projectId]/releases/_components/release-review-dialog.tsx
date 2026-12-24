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
import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowsClockwiseIcon,
  ArrowSquareOutIcon,
  CheckCircleIcon,
  CircleDashedIcon,
  ClockIcon,
  FlaskIcon,
  type Icon,
  UsersIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { Empty, EmptyContent, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Text, TypographyP, Title } from "@/components/ui/typography";
import { apiClient } from "@/lib/api-client-instance";
import { buildProjectSourceFileContentEditorHref } from "@/lib/projects/project-file-content-editor-routing";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { List, ListItem } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { SearchField } from "@/components/ui/search-field";
import { Language, LanguageFlag } from "@/components/ui/language";

import { releaseReviewDialogMessages as messages } from "./release-review-dialog.messages";
import {
  ALL_REVIEW_LOCALES,
  EMPTY_REVIEW_FILTERS,
  PUBLISH_TIMEOUT_MS,
  STATUS_TIMEOUT_MS,
  REVIEW_CHANGE_FILTERS,
  emptiedLocales,
  groupReviewRows,
  isWhitespaceOnlyChange,
  parseReleaseCachePurge,
  publishFailureKind,
  settlePublishFromLiveRelease,
  type PublishPhase,
  type ReleaseCachePurge,
  type ReleaseReceipt,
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

/** Amber needs a translator or approver, blue waits for reviewers, as in `DeliveryNeeds`. */
const EXCLUSION_REASONS = {
  untranslated: { message: messages.reasonUntranslated, intent: "neutral", Icon: CircleDashedIcon },
  not_approved: { message: messages.reasonNotApproved, intent: "warning", Icon: ClockIcon },
  waiting_for_reviews: {
    message: messages.reasonWaitingForReviews,
    intent: "info",
    Icon: UsersIcon,
  },
  source_outdated: {
    message: messages.reasonSourceOutdated,
    intent: "warning",
    Icon: ArrowsClockwiseIcon,
  },
} as const satisfies Record<
  ReleaseReviewExclusion["reason"],
  { message: MessageDescriptor; intent: "neutral" | "info" | "warning"; Icon: Icon }
>;

const BLOCKER_MESSAGES = {
  no_selection: messages.blockedNoSelection,
  no_changes: messages.blockedNoChanges,
  empty_release: messages.blockedEmpty,
  no_enabled_locales: messages.blockedNoEnabledLocales,
  mapping_target_removed: messages.blockedMappingTarget,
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

/** A release request that got an answer the dialog can act on. */
class ReleasePublishFailure extends Error {
  constructor(
    message: string,
    readonly status: number,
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
  destinationName: string | null;
};

type ReleaseResponseBody = {
  receipt: ReleaseReceipt;
  cachePurge?: unknown;
  alreadyPublished?: boolean;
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
  /** Called once a release is confirmed live, to refresh what the page shows. */
  onPublished: () => Promise<void>;
  fallbackErrorMessage: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [acknowledgedPreviewId, setAcknowledgedPreviewId] = useState<string | null>(null);
  const [phase, setPhase] = useState<PublishPhase>({ kind: "idle" });
  // A ref, not state: a second click in the same frame must see the first one.
  const inFlight = useRef(false);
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

  /** What apps get now; throws when it can't be read. */
  async function loadLiveRelease(): Promise<ReleaseReceipt | null> {
    const response = await distributionsApi()[":distributionId"]["live-release"].$get(
      { param },
      // The dialog stays locked while it waits: give up so the reviewer can close or check again.
      { init: { signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) } },
    );
    if (!response.ok) {
      throw new Error(fallbackErrorMessage);
    }
    const body = (await response.json()) as { liveRelease: ReleaseReceipt | null };
    return body.liveRelease;
  }

  async function settle(next: PublishPhase) {
    setPhase(next);
    if (next.kind === "published") {
      await onPublished();
      await queryClient.invalidateQueries({ queryKey });
    }
  }

  /** After an answer that never came back: is the reviewed release live? */
  async function checkStatus(previewId: string) {
    setPhase({ kind: "checking", previewId });
    try {
      const live = await loadLiveRelease();
      await settle(
        settlePublishFromLiveRelease(previewId, live, intl.formatMessage(messages.notLive)),
      );
    } catch {
      setPhase({ kind: "unconfirmed", previewId });
    }
  }

  async function publish(current: ReleaseReview) {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    const previewId = current.previewId;
    setPhase({ kind: "publishing", previewId });
    try {
      let response: Response;
      try {
        response = await distributionsApi()[":distributionId"].release.$post(
          {
            param,
            json: {
              previewId,
              acknowledgeEmptiedLocales:
                emptiedLocales(current).length > 0 ? acknowledged : undefined,
            },
          },
          { init: { signal: AbortSignal.timeout(PUBLISH_TIMEOUT_MS) } },
        );
      } catch {
        // Timed out or the connection dropped: the release may have landed.
        await checkStatus(previewId);
        return;
      }
      if (response.ok) {
        let body: ReleaseResponseBody;
        try {
          body = (await response.json()) as ReleaseResponseBody;
        } catch {
          // The release answered but the body was cut off: it most likely landed, so check.
          await checkStatus(previewId);
          return;
        }
        await settle({
          kind: "published",
          receipt: body.receipt,
          cachePurge: parseReleaseCachePurge(body.cachePurge),
          alreadyPublished: body.alreadyPublished === true,
        });
        return;
      }
      const body = await readErrorBody(response);
      const failure = new ReleasePublishFailure(
        body?.message ?? fallbackErrorMessage,
        response.status,
        body?.error ?? null,
      );
      switch (publishFailureKind(failure.status, failure.code)) {
        case "stale":
          toast.warning(intl.formatMessage(messages.staleToast));
          setAcknowledgedPreviewId(null);
          setPhase({ kind: "stale" });
          await reviewQuery.refetch();
          return;
        case "unknown":
          await checkStatus(previewId);
          return;
        case "failed": {
          const liveRelease = await loadLiveRelease().catch(() => undefined);
          setPhase({ kind: "failed", message: failure.message, liveRelease });
          return;
        }
      }
    } finally {
      inFlight.current = false;
    }
  }

  const busy = phase.kind === "publishing" || phase.kind === "checking";
  const canSubmit =
    canPublish &&
    review !== undefined &&
    review.blockers.length === 0 &&
    (emptied.length === 0 || acknowledged) &&
    !busy &&
    phase.kind !== "unconfirmed" &&
    !reviewQuery.isFetching;
  const destinationLabel =
    distribution.destinationName ?? intl.formatMessage(messages.customDestination);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // Keep the dialog while a publish is unsettled, so its outcome has somewhere to show.
        if (!open && !busy) {
          onClose();
        }
      }}
    >
      <DialogContent size="5xl" scroll="body" spacing="2u" data-testid="release-review-dialog">
        <DialogHeader>
          <DialogTitle>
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

        <ScrollArea overscroll="contain" bleed="3u" height="fill">
          <Box display="flex" flexDirection="column" spacing="2u">
            {phase.kind === "published" ? (
              <ReleaseReceiptView
                receipt={phase.receipt}
                cachePurge={phase.cachePurge}
                alreadyPublished={phase.alreadyPublished}
              />
            ) : (
              <>
                <PublishStatus phase={phase} destination={destinationLabel} />
                {reviewQuery.isPending ? (
                  <Box display="grid" spacing="1u" aria-busy="true">
                    <Skeleton height={8} width="full" />
                    <Skeleton height={24} width="full" />
                    <Skeleton height={24} width="full" />
                  </Box>
                ) : reviewQuery.isError ? (
                  <LoadError
                    title={<FormattedMessage {...messages.loadFailed} />}
                    description={reviewQuery.error.message}
                    onRetry={() => void reviewQuery.refetch()}
                  />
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
              </>
            )}
          </Box>
        </ScrollArea>

        <DialogFooter>
          {phase.kind === "published" ? (
            <Button type="button" onClick={onClose}>
              <FormattedMessage {...messages.done} />
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
                <FormattedMessage {...messages.cancel} />
              </Button>
              {canPublish && phase.kind === "unconfirmed" ? (
                <Button type="button" onClick={() => void checkStatus(phase.previewId)}>
                  <FormattedMessage {...messages.checkStatus} />
                </Button>
              ) : canPublish ? (
                <Button
                  type="button"
                  pending={busy}
                  pendingLabel={<FormattedMessage {...messages.publishing} />}
                  disabled={!canSubmit}
                  onClick={() => {
                    if (review) {
                      void publish(review);
                    }
                  }}
                >
                  {phase.kind === "failed" ? (
                    <FormattedMessage {...messages.publishAgain} />
                  ) : (
                    <FormattedMessage
                      {...messages.publish}
                      values={{ count: review?.totals.publishedEntries ?? 0 }}
                    />
                  )}
                </Button>
              ) : null}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Where an unfinished or failed publish stands, above the comparison. */
function PublishStatus({ phase, destination }: { phase: PublishPhase; destination: string }) {
  const intl = useIntl();
  switch (phase.kind) {
    case "idle":
    case "published":
      return null;
    case "publishing":
      return (
        <Alert announce="polite" intent="info">
          <Spinner aria-hidden />
          <AlertDescription>
            <FormattedMessage {...messages.publishingStatus} values={{ destination }} />
          </AlertDescription>
        </Alert>
      );
    case "checking":
      return (
        <Alert announce="polite" intent="info">
          <Spinner aria-hidden />
          <AlertDescription>
            <FormattedMessage {...messages.checkingStatus} />
          </AlertDescription>
        </Alert>
      );
    case "unconfirmed":
      return (
        <Alert announce="urgent" intent="warning">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage {...messages.unconfirmedTitle} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage {...messages.unconfirmedDescription} />
          </AlertDescription>
        </Alert>
      );
    case "stale":
      return (
        <Alert announce="urgent" intent="warning">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage {...messages.staleTitle} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage {...messages.staleDescription} />
          </AlertDescription>
        </Alert>
      );
    case "failed":
      return (
        <Alert announce="urgent" intent="destructive">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage {...messages.failedTitle} />
          </AlertTitle>
          <AlertDescription spacing="0.5u">
            <Text size="inherit">{phase.message}</Text>
            {phase.liveRelease ? (
              <Text size="inherit">
                <FormattedMessage
                  {...messages.stillLive}
                  values={{
                    sequence: phase.liveRelease.sequence,
                    releasedAt: intl.formatDate(phase.liveRelease.releasedAt, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }),
                  }}
                />
              </Text>
            ) : phase.liveRelease === null ? (
              <Text size="inherit">
                <FormattedMessage {...messages.stillUnpublished} />
              </Text>
            ) : null}
          </AlertDescription>
        </Alert>
      );
    default:
      return assertNever(phase);
  }
}

function CacheNote({ cachePurge }: { cachePurge: ReleaseCachePurge }) {
  switch (cachePurge) {
    case "failed":
    case "not_configured":
      return (
        <Alert announce="polite" intent="warning">
          <WarningIcon />
          <AlertTitle>
            <FormattedMessage {...messages.cacheWarningTitle} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage {...messages.cacheWarningDescription} />
          </AlertDescription>
        </Alert>
      );
    case "customer_cdn":
      return (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.cacheCustomerCdn} />
        </TypographyP>
      );
    case "purged":
      return (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.cachePurged} />
        </TypographyP>
      );
    case null:
      return null;
    default:
      return assertNever(cachePurge);
  }
}

function ReceiptRow({
  label,
  value,
  copyable,
  href,
}: {
  label: MessageDescriptor;
  value: string;
  copyable?: boolean;
  href?: string;
}) {
  const intl = useIntl();
  const labelText = intl.formatMessage(label);
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[10rem_1fr] sm:items-center sm:gap-3">
      <dt className="text-xs text-muted-foreground">{labelText}</dt>
      <dd className="flex min-w-0 items-center gap-1">
        <Text
          tagName="span"
          size={copyable ? "xsmall" : "small"}
          font={copyable ? "mono" : "sans"}
          breakBehavior={copyable ? "all" : "normal"}
          flexSize={copyable ? "grow" : undefined}
          minWidth={copyable ? "0" : undefined}
        >
          {value}
        </Text>
        {copyable ? (
          <CopyButton
            value={value}
            label={intl.formatMessage(messages.copyValue, { label: labelText })}
          />
        ) : null}
        {href ? (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={intl.formatMessage(messages.openExample)}
            render={<a href={href} target="_blank" rel="noreferrer" />}
          >
            <ArrowSquareOutIcon />
          </Button>
        ) : null}
      </dd>
    </div>
  );
}

/** What the reviewer needs to confirm the release and hand it to the app team. */
function ReleaseReceiptView({
  receipt,
  cachePurge,
  alreadyPublished,
}: {
  receipt: ReleaseReceipt;
  cachePurge: ReleaseCachePurge;
  alreadyPublished: boolean;
}) {
  const intl = useIntl();
  const destination =
    receipt.destination.kind === "hosted"
      ? intl.formatMessage(messages.hostedDestination)
      : (receipt.destination.name ?? intl.formatMessage(messages.customDestination));
  return (
    <Rows spacing="2u" data-testid="release-receipt">
      <Alert announce="polite" intent="success">
        <CheckCircleIcon />
        <AlertTitle>
          <FormattedMessage {...messages.publishedTitle} values={{ sequence: receipt.sequence }} />
        </AlertTitle>
        {alreadyPublished ? (
          <AlertDescription>
            <FormattedMessage {...messages.alreadyPublishedDescription} />
          </AlertDescription>
        ) : null}
      </Alert>
      <CacheNote cachePurge={cachePurge} />
      <dl
        aria-label={intl.formatMessage(messages.receiptLabel)}
        className="flex flex-col divide-y rounded-lg border px-3"
      >
        <ReceiptRow
          label={messages.receiptPublishedAt}
          value={intl.formatDate(receipt.releasedAt, { dateStyle: "medium", timeStyle: "long" })}
        />
        <ReceiptRow
          label={messages.receiptVersion}
          value={intl.formatMessage(messages.receiptVersionValue, {
            sequence: receipt.sequence,
            timestamp: String(receipt.timestamp),
          })}
        />
        <ReceiptRow label={messages.receiptDestination} value={destination} />
        <ReceiptRow label={messages.receiptHash} value={receipt.publicHash} copyable />
        <ReceiptRow label={messages.receiptManifest} value={receipt.manifestUrl} copyable />
        {receipt.exampleContentUrl ? (
          <ReceiptRow
            label={messages.receiptExample}
            value={receipt.exampleContentUrl}
            copyable
            href={receipt.exampleContentUrl}
          />
        ) : null}
      </dl>
    </Rows>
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
  const lostLocales = review.locales
    .filter((locale) => locale.removedFromRelease || locale.emptied)
    .map((locale) => locale.locale);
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
      <Row
        tagName="ul"
        role="list"
        aria-label={intl.formatMessage(messages.summaryLabel)}
        spacing="1u"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
        textSize="small"
      >
        <Text tagName="li" weight="medium" size="inherit">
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
        </Text>
        <Box tagName="li">
          <Badge intent="success" appearance="muted">
            <FormattedMessage {...messages.summaryAdded} values={{ count: review.totals.added }} />
          </Badge>
        </Box>
        <Box tagName="li">
          <Badge intent="info" appearance="muted">
            <FormattedMessage
              {...messages.summaryUpdated}
              values={{ count: review.totals.updated }}
            />
          </Badge>
        </Box>
        <Box tagName="li">
          <Badge intent="destructive" appearance="muted">
            <FormattedMessage
              {...messages.summaryRemoved}
              values={{ count: review.totals.removed }}
            />
          </Badge>
        </Box>
        {review.totals.lostApproval > 0 ? (
          <Box tagName="li">
            <Badge intent="warning" appearance="muted">
              <FormattedMessage
                {...messages.summaryLostApproval}
                values={{ count: review.totals.lostApproval }}
              />
            </Badge>
          </Box>
        ) : null}
        {review.totals.excludedNeverPublished > 0 ? (
          <Box tagName="li">
            <Badge variant="outline">
              <FormattedMessage
                {...messages.summaryExcluded}
                values={{ count: review.totals.excludedNeverPublished }}
              />
            </Badge>
          </Box>
        ) : null}
      </Row>

      {review.blockers.length > 0 ? (
        <Alert announce="static" intent="neutral">
          <AlertTitle>
            <FormattedMessage {...messages.blockedTitle} />
          </AlertTitle>
          <AlertDescription>
            {review.blockers.map((blocker) => (
              <Text size="inherit" key={blocker}>
                <FormattedMessage {...BLOCKER_MESSAGES[blocker]} />
              </Text>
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
          <AlertDescription spacing="1u">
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
          <AlertDescription spacing="0.5u">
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
            {lostLocales.length > 0 ? (
              <Text tagName="span" size="inherit">
                <FormattedMessage
                  {...messages.experimentsLosingLocales}
                  values={{ locales: listFormat(lostLocales) }}
                />
              </Text>
            ) : null}
            {review.baseline && review.baseline.format !== review.format ? (
              <Text tagName="span" size="inherit">
                <FormattedMessage {...messages.experimentsFormatChange} />
              </Text>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        <Select
          value={filters.locale}
          onValueChange={(value) =>
            onFiltersChange({ ...filters, locale: value ? String(value) : ALL_REVIEW_LOCALES })
          }
        >
          <SelectTrigger size="sm" aria-label={intl.formatMessage(messages.localeFilterLabel)}>
            <SelectValue>
              {localeSummary ? (
                <>
                  <LanguageFlag locale={localeSummary.locale} /> {localeLabel(localeSummary)}
                </>
              ) : (
                intl.formatMessage(messages.allLocales)
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_REVIEW_LOCALES}>
              <FormattedMessage {...messages.allLocales} />
            </SelectItem>
            {review.locales.map((locale) => (
              <SelectItem key={locale.locale} value={locale.locale}>
                <LanguageFlag locale={locale.locale} />
                {localeLabel(locale)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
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
          {REVIEW_CHANGE_FILTERS.map((filter) => (
            <ToggleGroupItem<ReviewChangeFilter> key={filter} value={filter}>
              <FormattedMessage {...CHANGE_FILTER_MESSAGES[filter]} />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <SearchField
          size="compact"
          width="small"
          value={filters.query}
          onValueChange={(query) => onFiltersChange({ ...filters, query })}
          label={intl.formatMessage(messages.searchLabel)}
          placeholder={intl.formatMessage(messages.searchPlaceholder)}
        />
      </Row>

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
        <Empty size="compact" frame="dashed">
          <EmptyHeader>
            <EmptyDescription>
              <FormattedMessage {...messages.noMatches} />
            </EmptyDescription>
          </EmptyHeader>
          {filters !== EMPTY_REVIEW_FILTERS ? (
            <EmptyContent>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onFiltersChange(EMPTY_REVIEW_FILTERS)}
              >
                <FormattedMessage {...messages.clearFilters} />
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        groups.map((group) => (
          <Rows
            tagName="section"
            key={group.exportPath}
            spacing="1u"
            aria-label={group.sourcePath ?? group.exportPath}
          >
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              <Title tagName="h3" typographyRole="group-title" breakBehavior="all">
                <Text tagName="span" font="mono" size="xsmall">
                  {group.sourcePath ?? group.exportPath}
                </Text>
              </Title>
              {group.sourcePath === null ? (
                <Badge variant="outline">
                  <FormattedMessage {...messages.fileRemoved} />
                </Badge>
              ) : null}
            </Row>
            <List variant="divided" frame="outline">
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
            </List>
          </Rows>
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
    <Row
      spacing="1u"
      alignY="center"
      wrap="wrap"
      constrainChildren={false}
      width="auto"
      minWidth="0"
    >
      <Text tagName="span" minWidth="0" font="mono" size="xsmall" breakBehavior="all">
        {keyName}
      </Text>
      <Badge variant="outline">
        <Language locale={locale} show="code" />
      </Badge>
      {children}
      {editorHref ? (
        <Button
          size="icon-sm"
          variant="ghost"
          selfAlign="end"
          aria-label={intl.formatMessage(messages.openInEditor, { key: keyName })}
          render={<Link href={editorHref} />}
        >
          <ArrowSquareOutIcon />
        </Button>
      ) : null}
    </Row>
  );
}

function ValueCell({ label, value }: { label: MessageDescriptor; value: string | null }) {
  return (
    <Rows spacing="0.5u" minWidth="0">
      <Text tagName="span" size="xsmall" tone="subtle">
        <FormattedMessage {...label} />
      </Text>
      {value === null ? (
        <Text tagName="span" size="xsmall" fontStyle="italic" tone="subtle">
          <FormattedMessage {...messages.emptyValue} />
        </Text>
      ) : (
        // dir="auto" keeps right-to-left copy readable; pre-wrap shows the copy's own spaces.
        <Box
          tagName="span"
          borderRadius="standard"
          background="faint"
          paddingX="1u"
          paddingY="0.5u"
        >
          <Text
            tagName="span"
            display="block"
            dir="auto"
            size="small"
            breakBehavior="word"
            preserveWhitespace
          >
            {value}
          </Text>
        </Box>
      )}
    </Rows>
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
    <ListItem>
      <Rows spacing="1u">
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
                  <FormattedMessage {...EXCLUSION_REASONS[change.exclusionReason].message} />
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
        <Grid columns={{ base: 1, medium: 2 }} spacing="1u">
          <ValueCell label={messages.columnLive} value={change.before} />
          <ValueCell label={messages.columnProposed} value={change.after} />
        </Grid>
      </Rows>
    </ListItem>
  );
}

function ExclusionRow({
  exclusion,
  editorHref,
}: {
  exclusion: ReleaseReviewExclusion;
  editorHref: string | null;
}) {
  const { message, intent, Icon: ReasonIcon } = EXCLUSION_REASONS[exclusion.reason];
  return (
    <ListItem>
      <Rows spacing="1u">
        <RowHeader keyName={exclusion.key} locale={exclusion.locale} editorHref={editorHref}>
          <Badge intent={intent} appearance="muted" multiline>
            <ReasonIcon aria-hidden />
            <FormattedMessage {...message} />
          </Badge>
        </RowHeader>
      </Rows>
    </ListItem>
  );
}
