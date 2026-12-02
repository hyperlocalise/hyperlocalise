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
import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";
import { toast } from "sonner";
import {
  ArrowRightIcon,
  CaretDownIcon,
  DotsThreeIcon,
  HighlighterIcon,
} from "@phosphor-icons/react";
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
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";
import { contentEditorGuidelineCheckMessages } from "@/components/content-editor/project-file/content-editor-guideline-checks.messages";
import { humanizeQaFindingMessage } from "@/lib/qa/humanize-qa-finding-message";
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
  type QaMqmFormValues,
} from "./qa-mqm-error-form";
import { qaMqmMessages as mqmMessages } from "./qa-mqm.messages";
import { qaMessages as m } from "./qa.messages";
import { qaFindingsTableMessages as originalMessages } from "./qa-findings-table.messages";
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
function findingDotClass(finding: QaFindingRow) {
  if (finding.status === "resolved") return "bg-success";
  if (finding.status === "ignored") return "bg-muted-foreground/40";
  if (finding.mqm?.scored) {
    if (finding.mqm.severity === "neutral") return "bg-muted-foreground/60";
    if (finding.mqm.severity === "minor") return "bg-warning";
    return "bg-destructive";
  }
  return finding.severity === "error" ? "bg-destructive" : "bg-warning";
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
  return humanizeQaFindingMessage(finding.message);
}

type QaSection = {
  id: string;
  checkType: string;
  findings: QaFindingRow[];
  hasError: boolean;
  hasOpen: boolean;
  /** Set when every finding in the group says the same thing, so rows need not repeat it. */
  commonMessage: string | null;
};

/** Groups findings by issue type: open groups first, then errors, then the biggest. */
export function buildQaSections(
  findings: readonly QaFindingRow[],
  intl: ReturnType<typeof useIntl>,
): QaSection[] {
  const sections = [...Map.groupBy(findings, (f) => f.checkType).entries()].map(
    ([checkType, rows]): QaSection => {
      const messages = new Set(rows.map((f) => findingDisplayMessage(f, intl)));
      const onlyMessage = messages.size === 1 ? [...messages][0]!.trim() : "";
      return {
        id: checkType,
        checkType,
        findings: rows,
        hasError: rows.some((f) => (f.status ?? "open") === "open" && isErrorFinding(f)),
        hasOpen: rows.some((f) => (f.status ?? "open") === "open"),
        commonMessage: rows.length > 1 && onlyMessage ? onlyMessage : null,
      };
    },
  );
  return sections.sort(
    (a, b) =>
      Number(b.hasOpen) - Number(a.hasOpen) ||
      Number(b.hasError) - Number(a.hasError) ||
      b.findings.length - a.findings.length,
  );
}

function sectionDotClass(section: QaSection) {
  if (!section.hasOpen) return "bg-muted-foreground/40";
  return section.hasError ? "bg-destructive" : "bg-warning";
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
  const bulkIgnore = useMutation({
    mutationFn: async ({ ids, reason: reviewReason }: { ids: string[]; reason: string }) => {
      for (let offset = 0; offset < ids.length; offset += BULK_REVIEW_BATCH_SIZE) {
        await client.qaReport.findings.reviewMany(organizationSlug, {
          findingIds: ids.slice(offset, offset + BULK_REVIEW_BATCH_SIZE),
          status: "ignored",
          reason: reviewReason,
        });
      }
    },
    onSuccess: async (_, { ids }) => {
      store.finishBulkIgnore();
      toast.success(intl.formatMessage(m.bulkIgnored, { count: ids.length }));
      await refresh();
    },
    onError: () => {
      toast.error(intl.formatMessage(m.reviewError));
      void refresh();
    },
  });
  const ignoreSelected = (reviewReason: string) =>
    bulkIgnore.mutate({ ids: selected.map((f) => f.id), reason: reviewReason });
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
      <div className="flex gap-2">
        <Button
          size="sm"
          type="submit"
          disabled={!store.canSubmitIgnore || review.isPending || bulkIgnore.isPending}
        >
          {intl.formatMessage(m.saveIgnore)}
        </Button>
        <Button variant="ghost" size="sm" type="button" onClick={() => store.closeIgnore()}>
          {intl.formatMessage(m.cancel)}
        </Button>
      </div>
    </form>
  );
  const promote = useMutation({
    mutationFn: async (ids: string[]) => {
      for (let offset = 0; offset < ids.length; offset += 100) {
        const json = { findingIds: ids.slice(offset, offset + 100) };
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
      }
    },
    onSuccess: async () => {
      store.clearSelection();
      await refresh();
    },
    onError: () => {
      toast.error(intl.formatMessage(originalMessages.promoteError));
      void refresh();
    },
  });
  const sections = buildQaSections(findings, intl);
  const eligibleIds = new Set(eligible.map((f) => f.id));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {canPromote && eligible.length ? (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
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
              {selected.length
                ? intl.formatMessage(m.selectedCount, { count: selected.length })
                : intl.formatMessage(m.selectAllOpen, { count: eligible.length })}
            </label>
          ) : null}
          {selected.length ? (
            <>
              {promotable.length ? (
                <Button
                  size="sm"
                  disabled={promote.isPending || bulkIgnore.isPending}
                  onClick={() => promote.mutate(promotable.map((f) => f.id))}
                >
                  {intl.formatMessage(m.createSelected, { count: promotable.length })}
                </Button>
              ) : null}
              <QaSendToLinearMenu
                organizationSlug={organizationSlug}
                findingIds={selected.map((f) => f.id)}
                disabled={promote.isPending || bulkIgnore.isPending}
                onSent={() => store.clearSelection()}
              />
              <QaIgnoreMenu
                label={intl.formatMessage(m.ignoreSelected, { count: selected.length })}
                variant="outline"
                disabled={promote.isPending || bulkIgnore.isPending}
                onIgnore={ignoreSelected}
                onOther={() => store.startBulkIgnore()}
              />
              <Button variant="ghost" size="sm" onClick={() => store.clearSelection()}>
                {intl.formatMessage(m.clearSelection)}
              </Button>
            </>
          ) : null}
        </div>
      </div>
      {store.isBulkIgnoring && selected.length
        ? ignoreForm(() => ignoreSelected(store.reason))
        : null}
      {review.isError ? <QaNotice message={intl.formatMessage(m.reviewError)} /> : null}
      {sections.map((section) => {
        const checkLabel = qaCheckLabel(section.checkType, intl);
        const collapsed = store.isSectionCollapsed(section.id);
        const sectionEligibleIds = section.findings
          .filter((f) => eligibleIds.has(f.id))
          .map((f) => f.id);
        const segments = Map.groupBy(section.findings, (f) =>
          JSON.stringify([f.projectId, f.sourcePath, f.key, f.targetLocale]),
        );
        const bodyId = `qa-section-${section.id}`;
        return (
          <section
            key={section.id}
            aria-label={checkLabel}
            className="overflow-hidden rounded-lg border border-border/60"
          >
            <div className="flex items-center gap-3 bg-muted/40 py-1.5 pr-2 pl-3">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                aria-expanded={!collapsed}
                aria-controls={bodyId}
                aria-label={intl.formatMessage(originalMessages.toggleSection, {
                  check: checkLabel,
                })}
                onClick={() => store.toggleSection(section.id)}
              >
                <CaretDownIcon
                  aria-hidden
                  className={cn(
                    "size-3.5 shrink-0 text-muted-foreground transition-transform",
                    collapsed && "-rotate-90",
                  )}
                />
                <span
                  aria-hidden
                  className={cn("size-2 shrink-0 rounded-full", sectionDotClass(section))}
                />
                <span className="shrink-0 text-sm font-medium">{checkLabel}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {intl.formatMessage(originalMessages.sectionCount, {
                    count: section.findings.length,
                  })}
                </span>
                {section.commonMessage ? (
                  <span
                    className="min-w-0 truncate text-sm text-muted-foreground"
                    title={section.commonMessage}
                  >
                    {section.commonMessage}
                  </span>
                ) : null}
              </button>
              {canPromote && sectionEligibleIds.length > 1 ? (
                <QaIgnoreMenu
                  label={intl.formatMessage(originalMessages.ignoreSection, {
                    count: sectionEligibleIds.length,
                  })}
                  variant="ghost"
                  disabled={promote.isPending || bulkIgnore.isPending}
                  onIgnore={(value) =>
                    bulkIgnore.mutate({ ids: sectionEligibleIds, reason: value })
                  }
                  onOther={() => store.startBulkIgnoreFor(sectionEligibleIds)}
                />
              ) : null}
            </div>
            {collapsed ? null : (
              <div id={bodyId} className="flex flex-col divide-y divide-border/60">
                {[...segments.entries()].map(([segmentKey, rows]) => {
                  const groupId = `${section.id}:${segmentKey}`;
                  const first = rows[0]!;
                  const fileName = qaFileName(first.sourcePath);
                  const completedAt = lastCompletedByProject?.[first.projectId];
                  const canShowWhitespace =
                    hasNotableWhitespace(first.sourceText) ||
                    hasNotableWhitespace(first.targetText);
                  const showWhitespace = canShowWhitespace && store.showsWhitespace(groupId);
                  const tokens = rows.flatMap((f) => f.relatedTokens ?? []);
                  // A reviewer marks a new error on the segment of one of its reviewable findings.
                  const anchor = canPromote
                    ? rows.find(
                        (f) =>
                          f.mqm?.scored && (f.status ?? "open") !== "resolved" && !f.needsRecheck,
                      )
                    : undefined;
                  return (
                    <div key={groupId} className="flex flex-col gap-2.5 px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            <p
                              className="truncate text-sm font-medium"
                              title={first.sourcePath ?? first.key}
                            >
                              {fileName ?? first.key}
                            </p>
                            <Badge variant="outline" className="font-mono">
                              {first.targetLocale}
                            </Badge>
                            {first.projectName ? (
                              <span className="text-xs text-muted-foreground">
                                {first.projectName}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                            {fileName ? (
                              <p className="truncate font-mono" title={first.key}>
                                {first.key}
                              </p>
                            ) : null}
                            {completedAt ? (
                              <p className="tabular-nums">
                                {intl.formatMessage(m.completedScanAt, {
                                  date: intl.formatDate(completedAt, {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }),
                                })}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {anchor ? (
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              aria-expanded={store.isAnnotating(groupId)}
                              onClick={() =>
                                store.isAnnotating(groupId)
                                  ? store.closeMqmForms()
                                  : store.startAnnotate(groupId)
                              }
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
                              {intl.formatMessage(
                                showWhitespace ? m.hideWhitespace : m.showWhitespace,
                              )}
                            </Button>
                          ) : null}
                          <Button
                            nativeButton={false}
                            render={<Link href={first.editorHref} />}
                            size="xs"
                            variant="outline"
                          >
                            {intl.formatMessage(m.review)}
                            <ArrowRightIcon data-icon="inline-end" />
                          </Button>
                        </div>
                      </div>
                      <div className="grid overflow-hidden rounded-md border border-border/60 md:grid-cols-2 md:divide-x md:divide-border/60">
                        <div className="min-w-0 px-3 py-2">
                          <p className="mb-1 text-xs font-medium text-muted-foreground">
                            {intl.formatMessage(m.source)}
                          </p>
                          <QaText
                            text={qaDisplayText(first.sourceText, first.targetText)}
                            tokens={tokens}
                            visibleWhitespace={showWhitespace}
                          />
                        </div>
                        <div className="min-w-0 border-t border-border/60 bg-muted/30 px-3 py-2 md:border-t-0">
                          <p className="mb-1 text-xs font-medium text-muted-foreground">
                            {intl.formatMessage(m.target)}
                          </p>
                          <QaText
                            text={qaDisplayText(first.targetText, first.sourceText)}
                            tokens={tokens}
                            visibleWhitespace={showWhitespace}
                          />
                        </div>
                      </div>
                      {anchor && store.isAnnotating(groupId) ? (
                        <QaMqmErrorForm
                          mode="annotate"
                          targetText={first.targetText}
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
                      <div className="flex flex-col gap-1">
                        {rows.map((finding) => {
                          const mqm = finding.mqm?.scored ? finding.mqm : undefined;
                          const fromReviewer = mqm?.origin === "reviewer";
                          const displayMessage = findingDisplayMessage(finding, intl);
                          const status = finding.status ?? "open";
                          const canReviewFinding =
                            canPromote && status !== "resolved" && !finding.needsRecheck;
                          const canChangeMqm =
                            canReviewFinding && status === "open" && Boolean(mqm);
                          return (
                            <div
                              key={finding.id}
                              className={cn(
                                "flex flex-col gap-2",
                                status !== "open" && "text-muted-foreground",
                              )}
                            >
                              <div className="flex min-h-8 items-center gap-2.5">
                                {canPromote && eligibleIds.has(finding.id) ? (
                                  <Checkbox
                                    checked={store.isSelected(finding.id)}
                                    aria-label={intl.formatMessage(m.select, {
                                      key: finding.key,
                                      locale: finding.targetLocale,
                                      check: qaCheckLabel(finding.checkType, intl),
                                    })}
                                    onCheckedChange={(checked) =>
                                      store.setSelected(finding.id, checked === true)
                                    }
                                  />
                                ) : null}
                                <span
                                  aria-hidden
                                  className={cn(
                                    "size-2 shrink-0 rounded-full",
                                    findingDotClass(finding),
                                  )}
                                />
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
                                        <span className="text-xs text-muted-foreground">
                                          {mqmDimensionLabel(mqm.dimension, intl)}
                                          {mqm.subcategory
                                            ? ` › ${mqmSubcategoryLabel(mqm.subcategory, intl)}`
                                            : ""}
                                        </span>
                                      ) : null}
                                      {mqm.origin !== "automatic" ? (
                                        <Badge variant="outline">
                                          {intl.formatMessage(
                                            fromReviewer
                                              ? mqmMessages.originReviewer
                                              : mqmMessages.originAi,
                                          )}
                                        </Badge>
                                      ) : null}
                                      {mqm.classified && !fromReviewer ? (
                                        <Badge variant="secondary">
                                          {intl.formatMessage(mqmMessages.reclassified)}
                                        </Badge>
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
                                          (finding.severity === "error"
                                            ? "text-destructive"
                                            : "text-warning-foreground"),
                                      )}
                                    >
                                      {intl.formatMessage(m[finding.severity])}
                                    </span>
                                  )}
                                  {section.commonMessage ? null : (
                                    <span className="min-w-0 whitespace-pre-wrap break-words">
                                      {displayMessage}
                                    </span>
                                  )}
                                  {status !== "open" ? (
                                    <Badge variant={findingStatusVariant(status)}>
                                      {intl.formatMessage(m[status])}
                                    </Badge>
                                  ) : null}
                                  {finding.needsRecheck ? (
                                    <Badge variant="outline">
                                      {intl.formatMessage(m.needsRecheckBadge)}
                                    </Badge>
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
                                    {explainFinding.isPending &&
                                    explainFinding.variables === finding.id
                                      ? intl.formatMessage(
                                          contentEditorGuidelineCheckMessages.explaining,
                                        )
                                      : intl.formatMessage(
                                          contentEditorGuidelineCheckMessages.explain,
                                        )}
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
                                    onReset={() =>
                                      classify.mutate({ id: finding.id, values: "reset" })
                                    }
                                    onRemove={() =>
                                      removeAnnotation.mutate({
                                        finding,
                                        restoreAnchorId:
                                          rows.find(
                                            (row) => row.id !== finding.id && row.mqm?.scored,
                                          )?.id ?? null,
                                      })
                                    }
                                  />
                                ) : null}
                                {canReviewFinding && status === "open" && !fromReviewer ? (
                                  <QaIgnoreMenu
                                    label={intl.formatMessage(m.ignore)}
                                    variant="ghost"
                                    disabled={review.isPending || bulkIgnore.isPending}
                                    onIgnore={(value) => ignoreOne(finding.id, value)}
                                    onOther={() => {
                                      review.reset();
                                      store.startIgnore(finding.id);
                                    }}
                                  />
                                ) : null}
                              </div>
                              {finding.ignoreReason ? (
                                <p className="pl-[18px] text-xs text-muted-foreground">
                                  {finding.ignoreReason}
                                </p>
                              ) : null}
                              {finding.message.trim() && displayMessage !== finding.message ? (
                                <details className="pl-[18px] text-xs text-muted-foreground">
                                  <summary className="cursor-pointer">
                                    {intl.formatMessage(m.technicalDetails)}
                                  </summary>
                                  <p className="mt-1 whitespace-pre-wrap break-words">
                                    {finding.message}
                                  </p>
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
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
      <div className="flex items-center gap-3">
        <p className="text-xs text-muted-foreground tabular-nums">
          {intl.formatMessage(m.shown, { shown: shownCount, total })}
        </p>
        {hasMore ? (
          <Button variant="ghost" size="sm" disabled={isLoadingMore} onClick={onLoadMore}>
            {intl.formatMessage(isLoadingMore ? m.loading : m.more)}
          </Button>
        ) : null}
      </div>
    </div>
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
      <DropdownMenuContent align="end" className="w-auto">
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
      <DropdownMenuContent align="end" className="w-auto">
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
}: {
  text: string;
  tokens: string[];
  visibleWhitespace: boolean;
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
    <p dir="auto" className="text-sm whitespace-pre-wrap break-words">
      {text ? (
        chunks.map((chunk, index) =>
          chunk.highlight ? (
            <mark
              key={index}
              className="rounded bg-accent text-accent-foreground underline decoration-dotted"
            >
              {renderQaChars(chunk.text, visibleWhitespace, nbspLabel)}
            </mark>
          ) : (
            <span key={index}>{renderQaChars(chunk.text, visibleWhitespace, nbspLabel)}</span>
          ),
        )
      ) : (
        <span className="text-muted-foreground">{intl.formatMessage(m.emptyText)}</span>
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
        <mark
          key={`nbsp-${index}`}
          title={nbspLabel}
          className="rounded-sm bg-warning/50 px-0.5 text-warning-foreground"
        >
          {(visibleWhitespace ? "·" : NBSP).repeat(count)}
        </mark>,
      );
      index = end;
      continue;
    }
    const mark = visibleWhitespace ? visibleWhitespaceMark(char) : null;
    if (mark) {
      const end = takeRun(value, index, char);
      nodes.push(
        <span key={index} className="text-muted-foreground">
          {mark.repeat(end - index)}
        </span>,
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
