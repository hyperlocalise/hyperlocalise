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
import { StatusDot, type StatusDotTone } from "@/components/ui/status-dot";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";
import { toast } from "sonner";
import {
  ArrowRightIcon,
  CaretDownIcon,
  CheckCircleIcon,
  DotsThreeIcon,
  HighlighterIcon,
  MinusCircleIcon,
  WarningCircleIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Grid } from "@/components/ui/layout/grid";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { OperationProgress } from "@/components/ui/operation-progress";
import { toastBulkResult } from "@/components/ui/bulk-result-toast";
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";
import { contentEditorGuidelineCheckMessages } from "@/components/content-editor/project-file/content-editor-guideline-checks.messages";
import {
  countNonBreakingSpaces,
  humanizeQaFindingMessage,
  parseWhitespaceMismatch,
} from "@/lib/qa/humanize-qa-finding-message";
import {
  createProjectQaReportClient,
  createWorkspaceQaReportClient,
  type ProjectQaFinding,
} from "@/lib/qa/qa-report-client";
import { translationQaFindingCheckTypes, type TranslationQaFindingCheckType } from "@/lib/qa/types";
import type { QaAnnotationBody } from "@/lib/go-svc/go-svc-qa-report-api";
import {
  mqmDimensionLabel,
  mqmSeverityLabel,
  mqmSeverityTextClass,
  mqmSubcategoryLabel,
  QaMqmErrorForm,
  QaMqmSelectableText,
  useQaMqmSpanSelection,
  type QaMqmFormValues,
} from "./qa-mqm-error-form";
import { qaMqmMessages as mqmMessages } from "./qa-mqm.messages";
import { qaMessages as m } from "./qa.messages";
import { qaFindingsTableMessages as originalMessages } from "./qa-findings-table.messages";
import { GuidelinePassage } from "./guideline-passage";
import { QaNotice } from "./qa-status";
import { QaSendToLinearMenu } from "./qa-send-to-linear-menu";
import { QaFindingsTableStore, selectQaFindings } from "./qa-findings-table-store";
import { qaDisplayText, qaFileName } from "./qa-display-text";

export type QaFindingRow = Omit<ProjectQaFinding, "sourcePath" | "category" | "relatedTokens"> & {
  projectName?: string;
  sourcePath?: string | null;
  category?: string;
  relatedTokens?: string[];
};
export function qaCheckLabel(check: string, intl: ReturnType<typeof useIntl>) {
  return intl.formatMessage(
    (translationQaFindingCheckTypes as readonly string[]).includes(check)
      ? m[check as TranslationQaFindingCheckType]
      : m.check,
  );
}

/** The small dot that marks a finding's severity, or that it was fixed or ignored. */
function findingDotTone(finding: QaFindingRow): StatusDotTone {
  if (finding.status === "resolved") return "success";
  if (finding.status === "ignored") return "neutral";
  if (finding.mqm?.scored) {
    if (finding.mqm.severity === "neutral") return "neutral";
    if (finding.mqm.severity === "minor") return "warning";
    return "destructive";
  }
  return finding.severity === "error" ? "destructive" : "warning";
}

/** Body of a classification request from the form's values. */
function classificationBody(values: QaMqmFormValues) {
  return {
    dimension: values.dimension,
    subcategory: values.subcategory,
    severity: values.severity,
  };
}

/** True when the finding counts as an error rather than a warning. */
function isErrorFinding(finding: QaFindingRow) {
  if (finding.mqm?.scored) {
    return finding.mqm.severity !== "neutral" && finding.mqm.severity !== "minor";
  }
  return finding.severity === "error";
}

/** The message a reviewer reads for a finding: humanized, or a reviewer's dimension. */
function findingDisplayMessage(finding: QaFindingRow, intl: ReturnType<typeof useIntl>) {
  const mqm = finding.mqm?.scored ? finding.mqm : undefined;
  if (mqm?.origin === "reviewer" && !finding.message.trim() && mqm.dimension) {
    return intl.formatMessage(mqmMessages.noComment, {
      dimension: mqmDimensionLabel(mqm.dimension, intl),
    });
  }
  const whitespace = parseWhitespaceMismatch(finding.message);
  if (whitespace) {
    const parts: string[] = [];
    if (whitespace.nbsp) {
      const dropped =
        countNonBreakingSpaces(finding.sourceText) - countNonBreakingSpaces(finding.targetText);
      parts.push(
        dropped > 0
          ? intl.formatMessage(m.whitespaceNbsp, { count: dropped })
          : intl.formatMessage(m.whitespaceNbspAdded),
      );
    }
    if (whitespace.leading) parts.push(intl.formatMessage(m.whitespaceLeading));
    if (whitespace.trailing) parts.push(intl.formatMessage(m.whitespaceTrailing));
    return parts.join(" ");
  }
  return humanizeQaFindingMessage(finding.message);
}

/** One row per string: findings on the same key, file and locale in the same project. */
function segmentId(finding: QaFindingRow) {
  return JSON.stringify([finding.projectId, finding.sourcePath, finding.key, finding.targetLocale]);
}

/**
 * The list's rows in the order the server sent them. It keeps a string's findings together
 * across pages, so a page that loads later adds rows at the end.
 */
export function buildQaSegments(findings: readonly QaFindingRow[]): QaFindingRow[][] {
  return [...Map.groupBy(findings, segmentId).values()];
}

/** The finding a collapsed row leads with: open before reviewed, then errors before warnings. */
function leadFinding(rows: readonly QaFindingRow[]) {
  const rank = (f: QaFindingRow) =>
    ((f.status ?? "open") === "open" ? 0 : 2) + (isErrorFinding(f) ? 0 : 1);
  return rows.reduce((best, f) => (rank(f) < rank(best) ? f : best), rows[0]!);
}

/** Points the row's open findings cost in the score. */
function rowPoints(rows: readonly QaFindingRow[]) {
  return rows.reduce((sum, f) => {
    const mqm = f.mqm;
    if (!mqm?.scored || (f.status ?? "open") !== "open") return sum;
    if (mqm.charge && mqm.charge !== "charged") return sum;
    return sum + mqm.points;
  }, 0);
}

/** A finding's state at a glance: fixed, ignored, an error or a warning, with the unicorn if AI found it. */
function FindingIcon({ finding }: { finding: QaFindingRow }) {
  const status = finding.status ?? "open";
  const className = "size-4 shrink-0";
  if (status === "resolved") {
    return <CheckCircleIcon aria-hidden className={cn(className, "text-success")} />;
  }
  if (status === "ignored") {
    return <MinusCircleIcon aria-hidden className={cn(className, "text-muted-foreground")} />;
  }
  const tone = isErrorFinding(finding)
    ? "text-destructive"
    : finding.mqm?.scored && finding.mqm.severity === "neutral"
      ? "text-muted-foreground"
      : "text-warning";
  const isAiFinding = finding.mqm?.origin === "ai" || finding.checkType === "quality_estimate";
  const SeverityIcon = isErrorFinding(finding) ? WarningCircleIcon : WarningIcon;
  return (
    <>
      <SeverityIcon aria-hidden className={cn(className, tone)} />
      {isAiFinding ? <UnicornIcon className={className} /> : null}
    </>
  );
}

/** How many findings show, and the next page loading as the end of the list scrolls in. */
function QaListFooter({
  shownCount,
  total,
  hasMore,
  isLoadingMore,
  onLoadMore,
}: {
  shownCount: number;
  total: number;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
}) {
  const intl = useIntl();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const canLoad = Boolean(hasMore && onLoadMore && !isLoadingMore);
  useEffect(() => {
    const element = sentinelRef.current;
    if (!element || !canLoad || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoadMore?.();
      },
      { rootMargin: "200px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [canLoad, onLoadMore]);
  return (
    <Box
      ref={sentinelRef}
      display="flex"
      alignY="center"
      alignX="center"
      spacing="1.5u"
      paddingY="0.5u"
    >
      <Text size="xsmall" tone="subtle" numeric="tabular">
        {intl.formatMessage(m.shown, { shown: shownCount, total })}
      </Text>
      {hasMore ? (
        <Button
          variant="ghost"
          size="xs"
          pending={isLoadingMore}
          pendingLabel={intl.formatMessage(m.loading)}
          onClick={onLoadMore}
        >
          {intl.formatMessage(m.more)}
        </Button>
      ) : null}
    </Box>
  );
}

function findingStatusVariant(status: QaFindingRow["status"]) {
  if (status === "resolved") return "success" as const;
  if (status === "ignored") return "secondary" as const;
  return "outline" as const;
}
export const QaFindingsTable = observer(function QaFindingsTable({
  organizationSlug,
  findings,
  total,
  shownCount,
  canPromote,
  canSendToLinear = false,
  promoteScope,
  projectId,
  lastCompletedByProject,
  hasMore,
  isLoadingMore,
  onLoadMore,
  onPromoted,
}: {
  organizationSlug: string;
  findings: QaFindingRow[];
  total: number;
  shownCount: number;
  canPromote: boolean;
  /** Filing findings in Linear needs a role that approves translations. */
  canSendToLinear?: boolean;
  promoteScope: "workspace" | "project";
  projectId?: string;
  lastCompletedByProject?: Record<string, string | null>;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  onPromoted?: () => void;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const queryClient = useQueryClient();
  const [store] = useState(() => new QaFindingsTableStore());
  const { eligible, selected, promotable } = selectQaFindings(findings, store.selectedIds);
  async function refresh() {
    await Promise.all(
      [
        "project-qa-reports",
        "workspace-qa-findings",
        "workspace-qa-reports",
        "cat-qa-scan-findings",
      ].map((key) => queryClient.invalidateQueries({ queryKey: [key, organizationSlug] })),
    );
    onPromoted?.();
  }
  const explainFinding = useMutation({
    mutationFn: (id: string) => client.qaReport.findings.explain(organizationSlug, id),
    onSuccess: async () => {
      await refresh();
    },
    onError: () => {
      toast.error(intl.formatMessage(m.explainError));
    },
  });
  const annotate = useMutation({
    mutationFn: ({ anchorId, body }: { anchorId: string; body: QaAnnotationBody }) =>
      client.qaReport.findings.annotate(organizationSlug, anchorId, body),
    onSuccess: async () => {
      store.closeMqmForms();
      toast.success(intl.formatMessage(mqmMessages.errorAdded));
      await refresh();
    },
    onError: () => {
      toast.error(intl.formatMessage(mqmMessages.annotateFailed));
    },
  });
  const classify = useMutation({
    mutationFn: ({ id, values }: { id: string; values: QaMqmFormValues | "reset" }) =>
      client.qaReport.findings.classify(
        organizationSlug,
        id,
        values === "reset" ? { reset: true } : classificationBody(values),
      ),
    onSuccess: async () => {
      store.closeMqmForms();
      toast.success(intl.formatMessage(mqmMessages.classificationSaved));
      await refresh();
    },
    onError: () => {
      toast.error(intl.formatMessage(mqmMessages.classifyFailed));
    },
  });
  const removeAnnotation = useMutation({
    mutationFn: ({ finding }: { finding: QaFindingRow; restoreAnchorId: string | null }) =>
      client.qaReport.findings.removeAnnotation(organizationSlug, finding.id),
    onSuccess: async (_, { finding, restoreAnchorId }) => {
      const mqm = finding.mqm;
      // Undo marks the same error again, on the segment of another finding that stays.
      const undo =
        restoreAnchorId && mqm?.dimension
          ? {
              label: intl.formatMessage(mqmMessages.undoRemove),
              onClick: () =>
                annotate.mutate({
                  anchorId: restoreAnchorId,
                  body: {
                    dimension: mqm.dimension!,
                    subcategory: mqm.subcategory,
                    severity: mqm.severity,
                    ...(mqm.spanStart != null && mqm.spanEnd != null
                      ? { spanStart: mqm.spanStart, spanEnd: mqm.spanEnd }
                      : {}),
                    comment: finding.message,
                  },
                }),
            }
          : undefined;
      toast.success(intl.formatMessage(mqmMessages.errorRemoved), { action: undo });
      await refresh();
    },
    onError: () => {
      toast.error(intl.formatMessage(mqmMessages.removeFailed));
    },
  });
  const mqmPending = annotate.isPending || classify.isPending || removeAnnotation.isPending;
  const review = useMutation({
    mutationFn: ({
      id,
      status,
      reason: reviewReason,
    }: {
      id: string;
      status: "open" | "ignored";
      reason?: string;
    }) =>
      client.qaReport.findings.review(organizationSlug, id, { status, reason: reviewReason ?? "" }),
    onSuccess: async () => {
      store.closeIgnore();
      await refresh();
    },
  });
  const bulkRun = useBulkRun<"ignore" | "promote">();
  const ignoreMany = async (ids: string[], reviewReason: string) => {
    const result = await bulkRun.run("ignore", {
      items: ids,
      batchSize: BULK_REVIEW_BATCH_SIZE,
      run: (findingIds) =>
        client.qaReport.findings.reviewMany(organizationSlug, {
          findingIds,
          status: "ignored",
          reason: reviewReason,
        }),
    });
    // Findings that could not be ignored stay selected, with the form open to try again.
    store.finishBulkIgnore(result.succeeded);
    toastBulkResult(intl, result, {
      success: (count) => intl.formatMessage(m.bulkIgnored, { count }),
      partial: (counts) => intl.formatMessage(m.bulkIgnoredPartial, counts),
      failure: (count) => intl.formatMessage(m.bulkIgnoreFailed, { count }),
      stopped: (counts) => intl.formatMessage(m.bulkIgnoreStopped, counts),
      onRetry: (failed) => void ignoreMany(failed, reviewReason),
    });
    await refresh();
  };
  const ignoreSelected = (reviewReason: string) =>
    void ignoreMany(
      selected.map((f) => f.id),
      reviewReason,
    );
  const ignoreOne = (id: string, reviewReason: string) => {
    review.reset();
    review.mutate({ id, status: "ignored", reason: reviewReason });
  };
  const ignoreForm = (onSubmit: () => void) => (
    <form
      className="flex max-w-xl flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Field>
        <FieldLabel htmlFor={`reason-${store.ignoringId}`}>
          {intl.formatMessage(m.reason)}
        </FieldLabel>
        <Input
          id={`reason-${store.ignoringId}`}
          value={store.reason}
          onChange={(event) => store.setReason(event.target.value)}
          required
          autoFocus
          maxLength={1000}
        />
        <FieldDescription>{intl.formatMessage(m.ignoreHelp)}</FieldDescription>
      </Field>
      <Row spacing="1u">
        <Button
          size="sm"
          type="submit"
          disabled={!store.canSubmitIgnore || review.isPending || bulkRun.isRunning}
        >
          {intl.formatMessage(m.saveIgnore)}
        </Button>
        <Button variant="ghost" size="sm" type="button" onClick={() => store.closeIgnore()}>
          {intl.formatMessage(m.cancel)}
        </Button>
      </Row>
    </form>
  );
  const promoteMany = async (ids: string[]) => {
    const result = await bulkRun.run("promote", {
      items: ids,
      batchSize: BULK_REVIEW_BATCH_SIZE,
      run: async (findingIds) => {
        const json = { findingIds };
        if (promoteScope === "project" && projectId)
          await createProjectQaReportClient(client).promoteFindings({
            param: { organizationSlug, projectId },
            json,
          });
        else
          await createWorkspaceQaReportClient(client).promoteFindings({
            param: { organizationSlug },
            json,
          });
      },
    });
    store.setManySelected(result.succeeded, false);
    toastBulkResult(intl, result, {
      success: (count) => intl.formatMessage(m.bulkPromoted, { count }),
      partial: (counts) => intl.formatMessage(m.bulkPromotedPartial, counts),
      failure: () => intl.formatMessage(originalMessages.promoteError),
      stopped: (counts) => intl.formatMessage(m.bulkPromoteStopped, counts),
      onRetry: (failed) => void promoteMany(failed),
    });
    await refresh();
  };
  const segments = buildQaSegments(findings);
  const eligibleIds = new Set(eligible.map((f) => f.id));
  const annotatingRows = segments.find((rows) => segmentId(rows[0]!) === store.annotatingGroupId);
  const selection = useQaMqmSpanSelection(
    annotatingRows?.[0]?.targetText ?? "",
    Boolean(annotatingRows),
  );
  const renderFinding = (finding: QaFindingRow, rows: QaFindingRow[]) => {
    const mqm = finding.mqm?.scored ? finding.mqm : undefined;
    const fromReviewer = mqm?.origin === "reviewer";
    const displayMessage = findingDisplayMessage(finding, intl);
    const status = finding.status ?? "open";
    const canReviewFinding = canPromote && status !== "resolved" && !finding.needsRecheck;
    const canChangeMqm = canReviewFinding && status === "open" && Boolean(mqm);
    return (
      <div
        key={finding.id}
        className={cn("flex flex-col gap-2", status !== "open" && "text-muted-foreground")}
      >
        <Box display="flex" minHeight="control" alignY="center" spacing="1.25u">
          {canPromote && rows.length > 1 && eligibleIds.has(finding.id) ? (
            <Checkbox
              checked={store.isSelected(finding.id)}
              disabled={bulkRun.isRunning}
              aria-label={intl.formatMessage(m.select, {
                key: finding.key,
                locale: finding.targetLocale,
                check: qaCheckLabel(finding.checkType, intl),
              })}
              onCheckedChange={(checked) => store.setSelected(finding.id, checked === true)}
            />
          ) : null}
          <StatusDot tone={findingDotTone(finding)} />
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            {mqm ? (
              <>
                <span
                  className={cn(
                    "text-xs font-medium tabular-nums",
                    status === "open" && mqmSeverityTextClass(mqm.severity),
                  )}
                >
                  {intl.formatMessage(mqmMessages.scoreImpact, {
                    severity: mqmSeverityLabel(mqm.severity, intl),
                    points: mqm.points,
                  })}
                </span>
                {mqm.dimension ? (
                  <Text tagName="span" size="xsmall" tone="subtle">
                    {mqmDimensionLabel(mqm.dimension, intl)}
                    {mqm.subcategory ? ` › ${mqmSubcategoryLabel(mqm.subcategory, intl)}` : ""}
                  </Text>
                ) : null}
                {mqm.origin !== "automatic" ? (
                  <Badge variant="outline">
                    {intl.formatMessage(
                      fromReviewer ? mqmMessages.originReviewer : mqmMessages.originAi,
                    )}
                  </Badge>
                ) : null}
                {mqm.classified && !fromReviewer ? (
                  <Badge variant="secondary">{intl.formatMessage(mqmMessages.reclassified)}</Badge>
                ) : null}
                {mqm.scored && mqm.charge && mqm.charge !== "charged" ? (
                  <Badge variant="outline">
                    {intl.formatMessage(
                      mqm.charge === "repeat"
                        ? mqmMessages.chargeRepeat
                        : mqm.charge === "duplicate"
                          ? mqmMessages.chargeDuplicate
                          : mqmMessages.chargeUnscored,
                    )}
                  </Badge>
                ) : null}
              </>
            ) : (
              <span
                className={cn(
                  "text-xs font-medium",
                  status === "open" &&
                    (finding.severity === "error" ? "text-destructive" : "text-warning"),
                )}
              >
                {intl.formatMessage(m[finding.severity])}
              </span>
            )}
            <Text
              tagName="span"
              minWidth="0"
              preserveWhitespace
              breakBehavior="word"
              size="inherit"
            >
              {displayMessage}
            </Text>
            {status !== "open" ? (
              <Badge variant={findingStatusVariant(status)}>{intl.formatMessage(m[status])}</Badge>
            ) : null}
            {finding.needsRecheck ? (
              <Badge variant="outline">{intl.formatMessage(m.needsRecheckBadge)}</Badge>
            ) : null}
            {finding.issueIdentifier ? (
              <Link
                className="text-xs text-foreground underline"
                href={`/org/${encodeURIComponent(organizationSlug)}/issues/${encodeURIComponent(finding.issueIdentifier)}`}
              >
                {intl.formatMessage(m.linkedIssue, {
                  identifier: finding.issueIdentifier,
                })}
              </Link>
            ) : null}
          </div>
          {status === "open" &&
          finding.checkType === "guideline" &&
          finding.reasoningAvailable &&
          finding.passageId ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={explainFinding.isPending}
              onClick={() => explainFinding.mutate(finding.id)}
            >
              {explainFinding.isPending && explainFinding.variables === finding.id
                ? intl.formatMessage(contentEditorGuidelineCheckMessages.explaining)
                : intl.formatMessage(contentEditorGuidelineCheckMessages.explain)}
            </Button>
          ) : null}
          {canReviewFinding && status === "ignored" ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={review.isPending}
              onClick={() => {
                review.reset();
                review.mutate({ id: finding.id, status: "open" });
              }}
            >
              {intl.formatMessage(m.undo)}
            </Button>
          ) : null}
          {canChangeMqm && mqm ? (
            <QaMqmActionsMenu
              disabled={mqmPending}
              canReset={mqm.origin === "automatic" && mqm.classified}
              canRemove={fromReviewer}
              onReclassify={() => store.startClassify(finding.id)}
              onReset={() => classify.mutate({ id: finding.id, values: "reset" })}
              onRemove={() =>
                removeAnnotation.mutate({
                  finding,
                  restoreAnchorId:
                    rows.find((row) => row.id !== finding.id && row.mqm?.scored)?.id ?? null,
                })
              }
            />
          ) : null}
          {canReviewFinding && status === "open" && !fromReviewer ? (
            <QaIgnoreMenu
              label={intl.formatMessage(m.ignore)}
              variant="ghost"
              disabled={review.isPending || bulkRun.isRunning}
              onIgnore={(value) => ignoreOne(finding.id, value)}
              onOther={() => {
                review.reset();
                store.startIgnore(finding.id);
              }}
            />
          ) : null}
        </Box>
        {finding.passageText ? (
          <GuidelinePassage className="ms-4.5" text={finding.passageText} />
        ) : null}
        {finding.ignoreReason ? (
          <p className="ps-4.5 text-xs text-muted-foreground">{finding.ignoreReason}</p>
        ) : null}
        {finding.message.trim() && displayMessage !== finding.message ? (
          <details className="ps-4.5 text-xs text-muted-foreground">
            <summary className="cursor-pointer">{intl.formatMessage(m.technicalDetails)}</summary>
            <Box paddingTop="0.5u">
              <Text tagName="p" size="inherit" preserveWhitespace breakBehavior="word">
                {finding.message}
              </Text>
            </Box>
          </details>
        ) : null}
        {mqm && store.isClassifying(finding.id) ? (
          <QaMqmErrorForm
            mode="classify"
            targetText={finding.targetText}
            initial={{
              dimension: mqm.dimension ?? "accuracy",
              subcategory: mqm.subcategory,
              severity: mqm.severity,
            }}
            pending={classify.isPending}
            onCancel={() => store.closeMqmForms()}
            onSubmit={(values) => classify.mutate({ id: finding.id, values })}
            onReset={
              mqm.origin === "automatic" && mqm.classified
                ? () => classify.mutate({ id: finding.id, values: "reset" })
                : undefined
            }
          />
        ) : null}
        {store.isIgnoring(finding.id)
          ? ignoreForm(() =>
              review.mutate({
                id: finding.id,
                status: "ignored",
                reason: store.reason,
              }),
            )
          : null}
      </div>
    );
  };
  return (
    <Rows spacing="1.5u">
      <Box display="flex" minHeight="control" flexWrap="wrap" alignY="center" spacing="1u">
        {canPromote && eligible.length ? (
          <Checkbox
            aria-label={intl.formatMessage(m.selectAllOpen, { count: eligible.length })}
            disabled={bulkRun.isRunning}
            checked={
              selected.length === 0
                ? false
                : selected.length === eligible.length
                  ? true
                  : "indeterminate"
            }
            onCheckedChange={(checked) =>
              checked ? store.selectAll(eligible.map((f) => f.id)) : store.clearSelection()
            }
          />
        ) : null}
        <Text tagName="span" size="small" tone="subtle" numeric="tabular">
          {selected.length
            ? intl.formatMessage(m.selectedCount, { count: selected.length })
            : intl.formatMessage(originalMessages.issueCount, { count: total })}
        </Text>
        {selected.length ? (
          <Row spacing="0.75u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            {promotable.length ? (
              <Button
                size="sm"
                variant="outline"
                disabled={bulkRun.isRunning}
                onClick={() => void promoteMany(promotable.map((f) => f.id))}
              >
                {intl.formatMessage(m.createSelected, { count: promotable.length })}
              </Button>
            ) : null}
            {canSendToLinear ? (
              <QaSendToLinearMenu
                organizationSlug={organizationSlug}
                findingIds={selected.map((f) => f.id)}
                disabled={bulkRun.isRunning}
                onSent={(findingIds) => store.setManySelected(findingIds, false)}
              />
            ) : null}
            <QaIgnoreMenu
              label={intl.formatMessage(m.ignoreSelected, { count: selected.length })}
              variant="outline"
              disabled={bulkRun.isRunning}
              onIgnore={ignoreSelected}
              onOther={() => store.startBulkIgnore()}
            />
            <Button
              variant="ghost"
              size="sm"
              disabled={bulkRun.isRunning}
              onClick={() => store.clearSelection()}
            >
              {intl.formatMessage(m.clearSelection)}
            </Button>
          </Row>
        ) : null}
        {bulkRun.progress ? (
          <OperationProgress
            layout="inline"
            label={intl.formatMessage(
              bulkRun.action === "ignore" ? m.bulkIgnoring : m.bulkPromoting,
            )}
            {...bulkRun.progress}
            isStopping={bulkRun.isStopping}
            onStop={bulkRun.progress.total > BULK_REVIEW_BATCH_SIZE ? bulkRun.stop : undefined}
          />
        ) : null}
      </Box>
      {store.isBulkIgnoring && selected.length
        ? ignoreForm(() => ignoreSelected(store.reason))
        : null}
      {review.isError ? <QaNotice message={intl.formatMessage(m.reviewError)} /> : null}
      <Box overflow="hidden" borderRadius="medium" border="standard" borderTone="faint">
        <Rows
          role="list"
          aria-label={intl.formatMessage(originalMessages.listLabel)}
          spacing="0"
          dividers="faint"
        >
          {segments.map((rows) => {
            const first = rows[0]!;
            const groupId = segmentId(first);
            const lead = leadFinding(rows);
            const fileName = qaFileName(first.sourcePath);
            const completedAt = lastCompletedByProject?.[first.projectId];
            const canShowWhitespace =
              hasNotableWhitespace(first.sourceText) || hasNotableWhitespace(first.targetText);
            // Space markers start on for a whitespace finding, where they are the point;
            // the toggle then hides them.
            const whitespaceFinding = rows.some((f) => parseWhitespaceMismatch(f.message));
            const showWhitespace =
              canShowWhitespace && store.showsWhitespace(groupId) !== whitespaceFinding;
            const tokens = rows.flatMap((f) => f.relatedTokens ?? []);
            const expanded = store.isGroupExpanded(groupId);
            const annotating = store.isAnnotating(groupId);
            const rowEligibleIds = canPromote
              ? rows.filter((f) => eligibleIds.has(f.id)).map((f) => f.id)
              : [];
            const rowSelectedCount = rowEligibleIds.filter((id) => store.isSelected(id)).length;
            const rowOpen = rows.some((f) => (f.status ?? "open") === "open");
            const points = rowPoints(rows);
            const detailsId = `qa-row-${groupId}`;
            // A reviewer marks a new error on the segment of one of its reviewable findings.
            const anchor = canPromote
              ? rows.find(
                  (f) => f.mqm?.scored && (f.status ?? "open") !== "resolved" && !f.needsRecheck,
                )
              : undefined;
            const leadMessage = findingDisplayMessage(lead, intl);
            const leadStatus = lead.status ?? "open";
            return (
              <div key={groupId} role="listitem" className={cn(expanded && "bg-muted/20")}>
                {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- The expand button in the row does the same. */}
                <div
                  className={cn(
                    "group flex cursor-pointer items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-accent-muted",
                    !rowOpen && "text-muted-foreground",
                  )}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest("a,button,input,label")) return;
                    store.toggleGroup(groupId);
                  }}
                >
                  <div className="flex w-4 shrink-0 justify-center">
                    {rowEligibleIds.length ? (
                      <Checkbox
                        revealOnHover
                        checked={
                          rowSelectedCount === 0
                            ? false
                            : rowSelectedCount === rowEligibleIds.length
                              ? true
                              : "indeterminate"
                        }
                        disabled={bulkRun.isRunning}
                        aria-label={intl.formatMessage(originalMessages.selectRow, {
                          key: first.key,
                        })}
                        onCheckedChange={(checked) =>
                          store.setManySelected(rowEligibleIds, checked === true)
                        }
                      />
                    ) : null}
                  </div>
                  <FindingIcon finding={lead} />
                  <Box display="flex" minWidth="0" flexSize="grow" alignY="baseline" spacing="1u">
                    <Tooltip whenTruncated>
                      <TooltipTrigger render={<span className="max-w-[60%] shrink-0 truncate" />}>
                        {leadMessage}
                      </TooltipTrigger>
                      <TooltipContent>{leadMessage}</TooltipContent>
                    </Tooltip>
                    {rows.length > 1 ? (
                      <Text
                        tagName="span"
                        flexSize="fixed"
                        size="xsmall"
                        tone="subtle"
                        numeric="tabular"
                      >
                        {intl.formatMessage(originalMessages.moreFindings, {
                          count: rows.length - 1,
                        })}
                      </Text>
                    ) : null}
                    <Tooltip whenTruncated>
                      <TooltipTrigger
                        render={
                          <Text
                            tagName="span"
                            minWidth="0"
                            lineClamp={1}
                            tone="subtle"
                            size="inherit"
                          />
                        }
                      >
                        {intl.formatMessage(originalMessages.sourceToTarget, {
                          source: qaDisplayText(first.sourceText, first.targetText),
                          target: qaDisplayText(first.targetText, first.sourceText),
                        })}
                      </TooltipTrigger>
                      <TooltipContent>{`${first.sourceText} → ${first.targetText}`}</TooltipContent>
                    </Tooltip>
                  </Box>
                  <Box
                    display="flex"
                    flexSize="fixed"
                    alignY="center"
                    spacing="1u"
                    textSize="xsmall"
                    textTone="subtle"
                  >
                    {points > 0 ? (
                      <Text tagName="span" tone="critical" numeric="tabular" size="inherit">
                        {intl.formatMessage(originalMessages.rowPoints, { points })}
                      </Text>
                    ) : null}
                    {!rowOpen && leadStatus !== "open" ? (
                      <Badge variant={findingStatusVariant(leadStatus)}>
                        {intl.formatMessage(m[leadStatus])}
                      </Badge>
                    ) : null}
                    <Tooltip whenTruncated>
                      <TooltipTrigger
                        render={<span className="hidden max-w-48 truncate font-mono lg:inline" />}
                      >
                        {first.key}
                      </TooltipTrigger>
                      <TooltipContent>{first.key}</TooltipContent>
                    </Tooltip>
                    <Badge variant="outline" font="mono">
                      {first.targetLocale}
                    </Badge>
                    {fileName ? (
                      <Tooltip disabled={!first.sourcePath}>
                        <TooltipTrigger
                          render={<span className="hidden max-w-40 truncate md:inline" />}
                        >
                          {fileName}
                        </TooltipTrigger>
                        <TooltipContent>{first.sourcePath}</TooltipContent>
                      </Tooltip>
                    ) : null}
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      aria-expanded={expanded}
                      aria-controls={detailsId}
                      aria-label={intl.formatMessage(originalMessages.toggleRow, {
                        key: first.key,
                      })}
                      onClick={() => store.toggleGroup(groupId)}
                    >
                      <CaretDownIcon
                        className={cn("transition-transform", !expanded && "-rotate-90")}
                      />
                    </Button>
                  </Box>
                </div>
                {expanded ? (
                  <Box
                    id={detailsId}
                    display="flex"
                    flexDirection="column"
                    spacing="1.5u"
                    paddingTop="0.5u"
                    paddingEnd="1.5u"
                    paddingBottom="1.5u"
                    paddingStart="5u"
                  >
                    <Grid columns={{ medium: 2, base: 1 }} spacing="1.5u">
                      <Rows spacing="0.5u" minWidth="0">
                        <Text size="xsmall" tone="subtle">
                          {intl.formatMessage(m.source)}
                        </Text>
                        <QaText
                          text={qaDisplayText(first.sourceText, first.targetText)}
                          tokens={tokens}
                          visibleWhitespace={showWhitespace}
                        />
                      </Rows>
                      <Box minWidth="0">
                        <Box tagName="p" textSize="xsmall" textTone="subtle" paddingBottom="0.5u">
                          {intl.formatMessage(m.target)}
                        </Box>
                        {annotating ? (
                          <QaMqmSelectableText
                            text={first.targetText}
                            selection={selection}
                            className="-mx-1 rounded-md bg-background px-1"
                          />
                        ) : (
                          <QaText
                            text={qaDisplayText(first.targetText, first.sourceText)}
                            tokens={tokens}
                            visibleWhitespace={showWhitespace}
                          />
                        )}
                      </Box>
                    </Grid>
                    <Rows spacing="0.5u">
                      {rows.map((finding) => renderFinding(finding, rows))}
                    </Rows>
                    <Row spacing="0.75u" alignY="center" wrap="wrap" constrainChildren={false}>
                      <Button render={<Link href={first.editorHref} />} size="xs" variant="outline">
                        {intl.formatMessage(m.review)}
                        <ArrowRightIcon data-icon="inline-end" />
                      </Button>
                      {anchor ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          aria-expanded={annotating}
                          onClick={() => {
                            if (annotating) {
                              store.closeMqmForms();
                              return;
                            }
                            selection.clear();
                            store.startAnnotate(groupId);
                          }}
                        >
                          <HighlighterIcon data-icon="inline-start" />
                          {intl.formatMessage(mqmMessages.markError)}
                        </Button>
                      ) : null}
                      {canShowWhitespace ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="ghost"
                          aria-pressed={showWhitespace}
                          onClick={() => store.toggleWhitespaceGroup(groupId)}
                        >
                          {intl.formatMessage(showWhitespace ? m.hideWhitespace : m.showWhitespace)}
                        </Button>
                      ) : null}
                      {canPromote && rowOpen && !rows.some((f) => f.mqm?.scored) ? (
                        <Text tagName="span" size="xsmall" tone="subtle">
                          {intl.formatMessage(mqmMessages.markErrorNeedsScoring)}
                        </Text>
                      ) : null}
                      <Row
                        width="auto"
                        minWidth="0"
                        pushToEnd
                        wrap="wrap"
                        constrainChildren={false}
                        alignY="center"
                        spacing="1u"
                        spacingY="0"
                        textSize="xsmall"
                        textTone="subtle"
                      >
                        {first.projectName ? (
                          <Text tagName="span" size="inherit">
                            {first.projectName}
                          </Text>
                        ) : null}
                        {completedAt ? (
                          <Text tagName="span" numeric="tabular" size="inherit">
                            {intl.formatMessage(m.completedScanAt, {
                              date: intl.formatDate(completedAt, {
                                dateStyle: "medium",
                                timeStyle: "short",
                              }),
                            })}
                          </Text>
                        ) : null}
                      </Row>
                    </Row>
                    {anchor && annotating ? (
                      <QaMqmErrorForm
                        mode="annotate"
                        targetText={first.targetText}
                        selection={selection}
                        pending={annotate.isPending}
                        onCancel={() => store.closeMqmForms()}
                        onSubmit={(values) =>
                          annotate.mutate({
                            anchorId: anchor.id,
                            body: {
                              ...classificationBody(values),
                              ...(values.spanStart != null && values.spanEnd != null
                                ? { spanStart: values.spanStart, spanEnd: values.spanEnd }
                                : {}),
                              comment: values.comment,
                            },
                          })
                        }
                      />
                    ) : null}
                  </Box>
                ) : null}
              </div>
            );
          })}
        </Rows>
      </Box>
      <QaListFooter
        shownCount={shownCount}
        total={total}
        hasMore={hasMore}
        isLoadingMore={isLoadingMore}
        onLoadMore={onLoadMore}
      />
    </Rows>
  );
});
const BULK_REVIEW_BATCH_SIZE = 100;
const IGNORE_REASONS = [m.ignoreFalsePositive, m.ignoreIntentional, m.ignoreBrandTerm];

/** Spaces that are easy to miss: non-breaking, tabs, line breaks, doubled or at the edges. */
function hasNotableWhitespace(text: string) {
  return /[\u00a0\t\r\n]| {2}|^\s|\s$/.test(text);
}

/** A finding's MQM actions: change its type or severity, reset it, or remove a reviewer's error. */
function QaMqmActionsMenu({
  disabled,
  canReset,
  canRemove,
  onReclassify,
  onReset,
  onRemove,
}: {
  disabled: boolean;
  canReset: boolean;
  canRemove: boolean;
  onReclassify: () => void;
  onReset: () => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={intl.formatMessage(mqmMessages.moreActions)}
          />
        }
      >
        <DotsThreeIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onReclassify}>
          {intl.formatMessage(mqmMessages.reclassify)}
        </DropdownMenuItem>
        {canReset ? (
          <DropdownMenuItem onClick={onReset}>
            {intl.formatMessage(mqmMessages.resetClassification)}
          </DropdownMenuItem>
        ) : null}
        {canRemove ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onRemove}>
              {intl.formatMessage(mqmMessages.removeError)}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function QaIgnoreMenu({
  label,
  variant,
  disabled,
  onIgnore,
  onOther,
}: {
  label: string;
  variant: "ghost" | "outline";
  disabled: boolean;
  onIgnore: (reason: string) => void;
  onOther: () => void;
}) {
  const intl = useIntl();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button type="button" variant={variant} size="sm" disabled={disabled} />}
      >
        {label}
        <CaretDownIcon data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{intl.formatMessage(m.ignoreBecause)}</DropdownMenuLabel>
          {IGNORE_REASONS.map((descriptor) => (
            <DropdownMenuItem
              key={descriptor.id}
              onClick={() => onIgnore(intl.formatMessage(descriptor))}
            >
              {intl.formatMessage(descriptor)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onOther}>{intl.formatMessage(m.ignoreOther)}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function QaText({
  text,
  tokens,
  visibleWhitespace,
  className,
}: {
  text: string;
  tokens: string[];
  visibleWhitespace: boolean;
  className?: string;
}) {
  const intl = useIntl();
  const matchingTokens = [...new Set(tokens)].filter(Boolean).sort((a, b) => b.length - a.length);
  const chunks: { text: string; highlight: boolean }[] = [];
  for (let index = 0; index < text.length;) {
    const token = matchingTokens.find((value) => text.startsWith(value, index));
    if (token) {
      chunks.push({ text: token, highlight: true });
      index += token.length;
    } else {
      const previous = chunks.at(-1);
      if (previous && !previous.highlight) previous.text += text[index];
      else chunks.push({ text: text[index]!, highlight: false });
      index++;
    }
  }
  const nbspLabel = intl.formatMessage(m.nbsp);
  return (
    <p dir="auto" className={cn("text-sm whitespace-pre-wrap break-words", className)}>
      {text ? (
        chunks.map((chunk, index) =>
          chunk.highlight ? (
            <mark
              key={index}
              className="rounded-sm bg-accent text-accent-foreground underline decoration-dotted"
            >
              {renderQaChars(chunk.text, visibleWhitespace, nbspLabel)}
            </mark>
          ) : (
            <Text tagName="span" size="inherit" key={index}>
              {renderQaChars(chunk.text, visibleWhitespace, nbspLabel)}
            </Text>
          ),
        )
      ) : (
        <Text tagName="span" tone="subtle" size="inherit">
          {intl.formatMessage(m.emptyText)}
        </Text>
      )}
    </p>
  );
}

const NBSP = "\u00a0";

function visibleWhitespaceMark(char: string): string | null {
  if (char === " ") return "·";
  if (char === "\t") return "⇥";
  if (char === "\n") return "↵\n";
  if (char === "\r") return "␍";
  return null;
}

function takeRun(value: string, start: number, char: string): number {
  let end = start + 1;
  while (end < value.length && value[end] === char) end += 1;
  return end;
}

function renderQaChars(value: string, visibleWhitespace: boolean, nbspLabel: string): ReactNode {
  const nodes: ReactNode[] = [];
  for (let index = 0; index < value.length;) {
    const char = value[index]!;
    if (char === NBSP) {
      const end = takeRun(value, index, NBSP);
      const count = end - index;
      nodes.push(
        <Tooltip key={`nbsp-${index}`}>
          <TooltipTrigger
            render={
              <mark
                aria-label={nbspLabel}
                className="rounded-sm bg-warning-solid/50 px-0.5 text-warning-foreground"
              />
            }
          >
            {(visibleWhitespace ? "·" : NBSP).repeat(count)}
          </TooltipTrigger>
          <TooltipContent>{nbspLabel}</TooltipContent>
        </Tooltip>,
      );
      index = end;
      continue;
    }
    const mark = visibleWhitespace ? visibleWhitespaceMark(char) : null;
    if (mark) {
      const end = takeRun(value, index, char);
      nodes.push(
        <Text tagName="span" key={index} tone="subtle" size="inherit">
          {mark.repeat(end - index)}
        </Text>,
      );
      index = end;
      continue;
    }
    const previous = nodes.at(-1);
    if (typeof previous === "string") nodes[nodes.length - 1] = previous + char;
    else nodes.push(char);
    index += 1;
  }
  return nodes;
}
