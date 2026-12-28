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
import { useRoomBeside } from "@/components/ui/side-panel";
import { contentLang } from "@/lib/i18n/content-language";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { observer } from "mobx-react-lite";
import { useIntl, type MessageDescriptor } from "react-intl";
import {
  CaretDownIcon,
  CheckCircleIcon,
  DotsThreeIcon,
  MinusCircleIcon,
  WarningCircleIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { IssueTrackerIcon } from "@/components/issue-tracker/issue-tracker-icon";
import { QueriesIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import { useRangeSelection } from "@/hooks/use-range-selection";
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
import { Label } from "@/components/ui/label";
import { Grid } from "@/components/ui/layout/grid";
import { Box } from "@/components/ui/layout/box";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import {
  bulkSelectionResult,
  type SelectionResult,
  useSelectionResult,
} from "@/components/ui/selection-result";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { Language } from "@/components/ui/language";
import { useAction } from "@/hooks/use-action";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { cn } from "@/lib/primitives/cn";
import {
  countNonBreakingSpaces,
  humanizeQaFindingMessage,
  parseWhitespaceMismatch,
} from "./showing-findings/humanize-qa-finding-message";
import type { ProjectQaFinding } from "./qa-finding";
import type { QaFindingActions, QaFindingAnnotation } from "./qa-finding-actions";
import {
  QaMqmErrorForm,
  QaMqmSelectableText,
  useQaMqmSpanSelection,
  type QaMqmFormValues,
} from "./qa-mqm-error-form";
import {
  mqmDimensionLabel,
  mqmSeverityLabel,
  mqmSubcategoryLabel,
} from "@/packages/qa/setting-checks/mqm-label";
import { qaMqmMessages as mqmMessages } from "./qa-mqm.messages";
import { qaMessages as m } from "./qa.messages";
import { qaFindingsTableMessages as originalMessages } from "./qa-findings-table.messages";
import { GuidelinePassage } from "./guideline-passage";
import { QA_NEXT_KEY, QA_PREVIOUS_KEY, QaFindingPanel } from "./showing-findings/qa-finding-panel";
import { QaFindingsTableStore, selectQaFindings } from "./store/qa-findings-table-store";
import {
  formatOverLimit,
  stringOverLimit,
} from "@/packages/strings/describing-strings/length-limit";
import { limitInLengthMessage } from "@/packages/strings/describing-strings/translation-length";
import { qaDisplayText, qaExcerpt, qaOverLimitExcerpt } from "./showing-findings/qa-display-text";
import { qaCheckLabel } from "@/packages/qa/setting-checks/qa-check-label";
import { QaText, type FindingTone } from "./showing-findings/qa-text";
import { qaGuidelineMessages } from "./qa-guideline.messages";
import { ExactTime } from "@/components/ui/relative-time";
import { SearchMatch } from "@/components/ui/search-match";

export type QaFindingRow = Omit<ProjectQaFinding, "sourcePath" | "category" | "relatedTokens"> & {
  projectName?: string;
  sourcePath?: string | null;
  category?: string;
  relatedTokens?: string[];
};
/** Red for an error and amber for a warning; neutral once it is fixed, ignored or costs nothing. */
function findingTone(finding: QaFindingRow): FindingTone {
  if ((finding.status ?? "open") !== "open") return "settled";
  if (finding.mqm?.scored && finding.mqm.severity === "neutral") return "settled";
  return isErrorFinding(finding) ? "error" : "warning";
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

/** How far a translation is over the limit that its finding names, or null for other findings. */
function findingLimit(finding: QaFindingRow) {
  const maxLength =
    finding.checkType === "length" ? limitInLengthMessage(finding.message) : undefined;
  const over = maxLength ? stringOverLimit({ targetText: finding.targetText, maxLength }) : 0;
  return maxLength && over > 0 ? { over, maxLength } : null;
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
  const limit = findingLimit(finding);
  if (limit) {
    return formatOverLimit(intl, limit.over, limit.maxLength);
  }
  return humanizeQaFindingMessage(finding.message);
}

/** Findings on the same key, file and locale in the same project are about one string. */
function segmentId(finding: QaFindingRow) {
  return JSON.stringify([finding.projectId, finding.sourcePath, finding.key, finding.targetLocale]);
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
      <SeverityIcon aria-hidden weight="fill" className={cn(className, tone)} />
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

const findingKey = (finding: QaFindingRow) => finding.id;

/** Where `useDoneMark` shows what was done in a finding's details, rather than on its row. */
const detailsPlace = (id: string) => `details:${id}`;

export type QaSendMenusProps = {
  /** The selected findings that have no issue there yet. */
  linearFindingIds: string[];
  jiraFindingIds: string[];
  disabled: boolean;
  /** Shows why nothing was sent. */
  failure: Pick<ReturnType<typeof useFailureNotice>, "show" | "clear">;
  /** Called with the findings that got an issue, and what to show. The others stay selected. */
  onSent: (findingIds: string[], result: SelectionResult) => void;
};

/** The findings of a scan, one per row, worst first, with the details of one beside them. */
export const QaFindingsTable = observer(function QaFindingsTable({
  findings,
  total,
  shownCount,
  canPromote,
  actions,
  renderReviewLink,
  renderQueryLink,
  renderCheckSetting,
  renderSendMenus,
  lastCompletedByProject,
  hasMore,
  isLoadingMore,
  onLoadMore,
  onKeepOpen,
  showsOpenOnly = false,
  openId,
  onOpenChange,
}: {
  findings: QaFindingRow[];
  total: number;
  shownCount: number;
  canPromote: boolean;
  actions: QaFindingActions;
  /** The link to the string in the editor. Its label is added to it. */
  renderReviewLink: (finding: QaFindingRow) => ReactElement;
  /** The link to the query made from a finding. It shows the query's identifier. */
  renderQueryLink: (query: { issueIdentifier: string; className: string }) => ReactElement;
  /** How strict the finding's check is, for its details. See `QaCheckSettingCard`. */
  renderCheckSetting?: (finding: QaFindingRow) => ReactNode;
  /** The menus that file the selected findings in Linear or Jira. */
  renderSendMenus?: (props: QaSendMenusProps) => ReactNode;
  lastCompletedByProject?: Record<string, string | null>;
  /** True while the list shows only open findings, so an ignored one leaves it. */
  showsOpenOnly?: boolean;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  /** Called with true while the table shows a result or an Undo, so keep it even when no finding is left. */
  onKeepOpen?: (keepOpen: boolean) => void;
  /** The finding whose details are open. Pass it with `onOpenChange` to keep it in the address. */
  openId?: string | null;
  onOpenChange?: (id: string | null) => void;
}) {
  const intl = useIntl();
  const bulkFailure = useFailureNotice();
  const bulkResult = useSelectionResult();
  const done = useDoneMark();
  const handledRow = useRemovedRow(findings, findingKey);
  /** Brings back the finding that `handledRow` keeps in the list. */
  const [undoHandled, setUndoHandled] = useState<(() => void) | null>(null);
  const keepsOpen = handledRow.hasRemoved || bulkResult.shown !== null;
  useEffect(() => {
    onKeepOpen?.(keepsOpen);
    return () => onKeepOpen?.(false);
  }, [keepsOpen, onKeepOpen]);
  const failure = useFailureNotice();
  const [failedId, setFailedId] = useState<string | null>(null);
  /** Says it in the finding's details, or above the list when they are closed. */
  const showFailure = (id: string, message: MessageDescriptor) => {
    setFailedId(id);
    failure.show(intl.formatMessage(message));
  };
  const [store] = useState(() => new QaFindingsTableStore());
  const [ownActiveId, setOwnActiveId] = useState<string | null>(null);
  const activeId = openId === undefined ? ownActiveId : openId;
  const setActiveId = onOpenChange ?? setOwnActiveId;
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<{ id: string; top: number } | null>(null);
  // Only the pointer gets motion. Keys show their result at once.
  const byPointerRef = useRef(false);
  const [panelGlides, setPanelGlides] = useState(false);
  /** Folds ignored rows away before the list reloads without them. */
  const foldRows = async (ids: readonly string[]) => {
    if (!showsOpenOnly || !byPointerRef.current) return () => {};
    return foldAway(ids.map((id) => rowElement(listRef.current, id)));
  };
  const { eligible, selected, promotable, sendableToLinear, sendableToJira } = selectQaFindings(
    findings,
    store.selectedIds,
  );
  const explainFinding = useAction({
    onStart: failure.clear,
    run: (id: string) => actions.explain(id),
    onDone: actions.refresh,
    onFail: (id) => showFailure(id, m.explainError),
  });
  const annotate = useAction({
    onStart: failure.clear,
    run: ({
      anchorId,
      body,
    }: {
      anchorId: string;
      body: QaFindingAnnotation;
      /** It was removed a moment ago, so its old row makes way for the new one. */
      restores?: boolean;
    }) => actions.annotate(anchorId, body),
    onDone: async (_, { anchorId, restores }) => {
      store.closeMqmForms();
      await actions.refresh();
      if (restores) handledRow.clear();
      done.show(
        intl.formatMessage(restores ? doneMarkMessages.restored : doneMarkMessages.added),
        restores ? anchorId : detailsPlace(anchorId),
      );
    },
    onFail: ({ anchorId }) => showFailure(anchorId, mqmMessages.annotateFailed),
  });
  const classify = useAction({
    onStart: failure.clear,
    run: ({ id, values }: { id: string; values: QaMqmFormValues | "reset" }) =>
      actions.classify(id, values === "reset" ? { reset: true } : classificationBody(values)),
    onDone: async (_, { id }) => {
      store.closeMqmForms();
      await actions.refresh();
      done.show(intl.formatMessage(doneMarkMessages.saved), detailsPlace(id));
    },
    onFail: ({ id }) => showFailure(id, mqmMessages.classifyFailed),
  });
  const removeAnnotation = useAction({
    onStart: failure.clear,
    run: ({ finding }: { finding: QaFindingRow; restoreAnchorId: string | null }) =>
      actions.removeAnnotation(finding.id),
    onDone: async (_, { finding, restoreAnchorId }) => {
      const mqm = finding.mqm;
      // Undo marks the same error again, on the segment of another finding that stays.
      const undo =
        restoreAnchorId && mqm?.dimension
          ? () =>
              annotate.start({
                restores: true,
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
              })
          : null;
      setUndoHandled(() => undo);
      handledRow.remove(finding, intl.formatMessage(doneMarkMessages.removed), {
        canUndo: undo !== null,
      });
      await actions.refresh();
    },
    onFail: ({ finding }) => showFailure(finding.id, mqmMessages.removeFailed),
  });
  const mqmPending = annotate.isPending || classify.isPending || removeAnnotation.isPending;
  const review = useAction({
    onStart: failure.clear,
    onFail: ({ id }) => showFailure(id, m.reviewError),
    run: ({
      id,
      status,
      reason: reviewReason,
    }: {
      id: string;
      status: "open" | "ignored";
      reason?: string;
    }) => actions.review(id, { status, reason: reviewReason ?? "" }),
    onDone: async (_, { id, status }) => {
      store.closeIgnore();
      if (status !== "ignored") {
        await actions.refresh();
        handledRow.clear();
        done.show(intl.formatMessage(doneMarkMessages.restored), [id, detailsPlace(id)]);
        return;
      }
      const ignored = findings.find((finding) => finding.id === id);
      if (ignored) {
        setUndoHandled(() => () => review.start({ id, status: "open" }));
        handledRow.remove(ignored, intl.formatMessage(m.ignored), { canUndo: true });
      }
      // The finding leaves the open list, so the details go on to the next one.
      if (showsOpenOnly && id === activeId) {
        const index = findings.findIndex((f) => f.id === id);
        setActiveId((findings[index + 1] ?? findings[index - 1])?.id ?? null);
      }
      await actions.refresh();
    },
  });
  const bulkRun = useBulkRun<"ignore" | "promote">();
  const showBulkResult = (result: SelectionResult | null) => {
    if (result) bulkResult.show(result);
  };
  const startBulk = () => {
    bulkFailure.clear();
    bulkResult.clear();
    handledRow.clear();
  };
  const ignoreMany = async (ids: string[], reviewReason: string) => {
    startBulk();
    const result = await bulkRun.run("ignore", {
      items: ids,
      batchSize: BULK_REVIEW_BATCH_SIZE,
      run: (findingIds) =>
        actions.reviewMany({
          findingIds,
          status: "ignored",
          reason: reviewReason,
        }),
    });
    // Findings that could not be ignored stay selected, with the form open to try again.
    store.finishBulkIgnore(result.succeeded);
    showBulkResult(
      bulkSelectionResult(intl, result, {
        success: (count) => intl.formatMessage(m.bulkIgnored, { count }),
        partial: (counts) => intl.formatMessage(m.bulkIgnoredPartial, counts),
        failure: (count) => intl.formatMessage(m.bulkIgnoreFailed, { count }),
        stopped: (counts) => intl.formatMessage(m.bulkIgnoreStopped, counts),
        onRetry: (failed) => void ignoreMany(failed, reviewReason),
      }),
    );
    const unfold = await foldRows(result.succeeded);
    await actions.refresh();
    unfold();
  };
  const ignoreSelected = (reviewReason: string) =>
    void ignoreMany(
      selected.map((f) => f.id),
      reviewReason,
    );
  const ignoreOne = (id: string, reviewReason: string) => {
    review.start({ id, status: "ignored", reason: reviewReason });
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
    startBulk();
    const result = await bulkRun.run("promote", {
      items: ids,
      batchSize: BULK_REVIEW_BATCH_SIZE,
      run: actions.createQueries,
    });
    store.setManySelected(result.succeeded, false);
    showBulkResult(
      bulkSelectionResult(intl, result, {
        success: (count) => intl.formatMessage(m.bulkPromoted, { count }),
        partial: (counts) => intl.formatMessage(m.bulkPromotedPartial, counts),
        failure: () => intl.formatMessage(originalMessages.promoteError),
        stopped: (counts) => intl.formatMessage(m.bulkPromoteStopped, counts),
        onRetry: (failed) => void promoteMany(failed),
      }),
    );
    await actions.refresh();
  };
  const eligibleIds = new Set(eligible.map((f) => f.id));
  const select = useRangeSelection({
    ids: eligible.map((f) => f.id),
    selectedCount: selected.length,
    onSelect: (ids, checked) => store.setManySelected(ids, checked),
  });
  const active = findings.find((f) => f.id === activeId);
  const activeIndex = active ? findings.indexOf(active) : -1;
  const annotatingRow = findings.find((f) => f.id === store.annotatingGroupId);
  const selection = useQaMqmSpanSelection(annotatingRow?.targetText ?? "", Boolean(annotatingRow));
  // Below this width the details slide over the page, and the list keeps its columns.
  const beside = useRoomBeside() && Boolean(active);
  const openFinding = (id: string | null, how: "press" | "step" = "press") => {
    store.closeMqmForms();
    store.closeIgnore();
    failure.clear();
    const pressedRow = how === "press" ? rowElement(listRef.current, id ?? activeId) : null;
    anchorRef.current = pressedRow
      ? { id: (id ?? activeId)!, top: pressedRow.getBoundingClientRect().top }
      : null;
    setPanelGlides(how === "press" && byPointerRef.current && !beside);
    setActiveId(id);
    // Closing leaves the keyboard where the finding is.
    if (!id)
      pressedRow
        ?.querySelector<HTMLElement>("button[aria-expanded]")
        ?.focus({ preventScroll: true });
  };
  const step = (by: -1 | 1) => {
    const next = findings[activeIndex === -1 ? 0 : activeIndex + by];
    if (next) openFinding(next.id, "step");
  };
  // Opening the details changes every row's height. The pressed row stays under the pointer, and
  // stepping through the list only scrolls when the next row is out of view.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    anchorRef.current = null;
    if (!anchor) {
      if (activeId) rowElement(listRef.current, activeId)?.scrollIntoView({ block: "nearest" });
      return;
    }
    const row = rowElement(listRef.current, anchor.id);
    const moved = row ? row.getBoundingClientRect().top - anchor.top : 0;
    if (row && moved) scrollParent(row).scrollTop += moved;
  }, [activeId]);
  useShortcutGroup({
    id: "qa-findings",
    label: intl.formatMessage(m.findings),
    priority: SHORTCUT_PRIORITY.page,
    shortcuts: [
      {
        id: "next",
        label: intl.formatMessage(originalMessages.nextFinding),
        keys: QA_NEXT_KEY,
        repeat: true,
        run: () => step(1),
      },
      {
        id: "previous",
        label: intl.formatMessage(originalMessages.previousFinding),
        keys: QA_PREVIOUS_KEY,
        repeat: true,
        run: () => step(-1),
      },
      ...(active
        ? [
            {
              id: "close",
              label: intl.formatMessage(originalMessages.closeDetails),
              keys: "esc",
              run: () => openFinding(null),
            },
          ]
        : []),
    ],
  });
  // The server sends errors first, so this keeps its order and each page adds rows at the end.
  const groups = [
    ...Map.groupBy(handledRow.rows, (f) => (isErrorFinding(f) ? "error" : "warning")),
  ];

  const undoButton = (finding: QaFindingRow) =>
    undoHandled ? (
      <Button
        size="xs"
        variant="outline"
        pending={review.isPending || annotate.isPending}
        aria-label={intl.formatMessage(originalMessages.undoFor, { key: finding.key })}
        onClick={undoHandled}
      >
        {intl.formatMessage(doneMarkMessages.undo)}
      </Button>
    ) : null;

  const textsOf = (finding: QaFindingRow) => {
    const canShowWhitespace =
      hasNotableWhitespace(finding.sourceText) || hasNotableWhitespace(finding.targetText);
    // Space markers start on for a whitespace finding, where they are the point; the menu hides them.
    const whitespaceFinding = parseWhitespaceMismatch(finding.message) !== null;
    return {
      canShowWhitespace,
      showWhitespace: canShowWhitespace && store.showsWhitespace(finding.id) !== whitespaceFinding,
      source: qaDisplayText(finding.sourceText, finding.targetText),
      target: qaDisplayText(finding.targetText, finding.sourceText),
    };
  };

  const renderRow = (finding: QaFindingRow) => {
    const { source, target, showWhitespace } = textsOf(finding);
    const status = finding.status ?? "open";
    const tone = findingTone(finding);
    const overLimit = findingLimit(finding)?.over;
    const tokens = finding.relatedTokens ?? [];
    const isActive = finding.id === active?.id;
    const handledMark = handledRow.markAt(finding.id);
    const compared = tone !== "settled";
    // Below the check's name, the texts line up with it; beside it, they need no inset.
    const textInset = beside ? "ps-6" : "ps-6 xl:ps-0";
    const text = { tokens, tone, visibleWhitespace: showWhitespace, lineClamp: 3 } as const;
    return (
      <div
        key={finding.id}
        role="listitem"
        data-finding={finding.id}
        aria-current={isActive || undefined}
        className={cn(
          "relative flex items-start gap-3 px-3 py-3 hover:bg-accent-muted active:bg-accent",
          store.isSelected(finding.id) && "bg-primary-muted/40 hover:bg-primary-muted/40",
          isActive && "bg-primary-muted hover:bg-primary-muted active:bg-primary-muted",
        )}
      >
        {canPromote ? (
          <div className="relative z-10 pt-0.5">
            <Checkbox
              checked={store.isSelected(finding.id)}
              disabled={bulkRun.isRunning || !eligibleIds.has(finding.id)}
              aria-label={intl.formatMessage(m.select, {
                key: finding.key,
                locale: finding.targetLocale,
                check: qaCheckLabel(finding.checkType, intl),
              })}
              onCheckedChange={(checked, { shiftKey }) =>
                select(finding.id, checked === true, shiftKey)
              }
            />
          </div>
        ) : null}
        <Box flexSize="fill">
          <Grid
            columns={beside ? 1 : { base: 1, extraLarge: ["fill", "fill", "fill"] }}
            spacing="3u"
            spacingY="0.5u"
            alignY="start"
          >
            <Row spacing="1u" alignY="start">
              <Box display="flex" flexSize="fixed" spacing="0.5u" paddingTop="0.25u">
                <FindingIcon finding={finding} />
              </Box>
              <Rows spacing="0.25u" minWidth="0">
                {/* The name opens the details, and its press area covers the row. */}
                <button
                  type="button"
                  id={`${listId}-${finding.id}-check`}
                  // Many rows fail the same check, so the string's key is part of the name.
                  aria-labelledby={`${listId}-${finding.id}-check ${listId}-${finding.id}-key`}
                  aria-expanded={isActive}
                  onClick={() => openFinding(isActive ? null : finding.id)}
                  className={cn(
                    "text-start text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset",
                    tone === "error"
                      ? "text-destructive"
                      : tone === "warning"
                        ? "text-warning"
                        : "text-foreground",
                  )}
                >
                  <VisuallyHidden>{intl.formatMessage(m[finding.severity])} </VisuallyHidden>
                  {qaCheckLabel(finding.checkType, intl)}
                </button>
                <Text size="small" tone="content" breakBehavior="anywhere" lineClamp={3}>
                  {findingDisplayMessage(finding, intl)}
                </Text>
              </Rows>
            </Row>
            <div className={textInset}>
              <QaText
                text={qaExcerpt(source, tokens)}
                translations={compared ? [target] : undefined}
                {...text}
              />
            </div>
            <div className={textInset}>
              <QaText
                text={overLimit ? qaOverLimitExcerpt(target, overLimit) : qaExcerpt(target, tokens)}
                overLimit={overLimit}
                source={compared ? source : undefined}
                {...text}
                lang={contentLang(finding.targetLocale)}
              />
            </div>
          </Grid>
          <div className="ps-6 pt-1.5">
            <Row
              spacing="1.5u"
              spacingY="0.25u"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
              textSize="xsmall"
              textTone="subtle"
            >
              <Text tagName="span" size="inherit" tone="content">
                <Language locale={finding.targetLocale} />
              </Text>
              <Text
                tagName="span"
                id={`${listId}-${finding.id}-key`}
                size="inherit"
                font="mono"
                breakBehavior="anywhere"
              >
                <SearchMatch text={finding.key} />
              </Text>
              {finding.projectName ? (
                <Text tagName="span" size="inherit" breakBehavior="anywhere">
                  {finding.projectName}
                </Text>
              ) : null}
              {status !== "open" ? (
                <StatusBadge status={status === "resolved" ? "done" : "stopped"}>
                  {intl.formatMessage(m[status])}
                </StatusBadge>
              ) : null}
              {finding.needsRecheck ? (
                <Badge variant="outline">{intl.formatMessage(m.needsRecheckBadge)}</Badge>
              ) : null}
              {finding.issueIdentifier ? (
                <Badge variant="outline">
                  {intl.formatMessage(m.linkedIssue, { identifier: finding.issueIdentifier })}
                </Badge>
              ) : null}
              {finding.linearIssue ? (
                <Badge variant="outline">
                  <IssueTrackerIcon tracker="linear" size="small" />
                  {intl.formatMessage(originalMessages.linearIssueBadge, {
                    identifier: finding.linearIssue.identifier,
                  })}
                </Badge>
              ) : null}
              {finding.jiraIssue ? (
                <Badge variant="outline">
                  <IssueTrackerIcon tracker="jira" size="small" />
                  {intl.formatMessage(originalMessages.jiraIssueBadge, {
                    identifier: finding.jiraIssue.identifier,
                  })}
                </Badge>
              ) : null}
            </Row>
          </div>
        </Box>
        <div className="relative z-10">
          <Row spacing="1u" alignX="end" alignY="center" wrap="wrap" constrainChildren={false}>
            {handledMark ?? done.markAt(finding.id)}
            {!handledMark ? (
              <Button render={renderReviewLink(finding)} size="xs" variant="outline">
                {intl.formatMessage(m.review)}
              </Button>
            ) : (
              undoButton(finding)
            )}
          </Row>
        </div>
      </div>
    );
  };

  /** On a phone the details cover the list, so the last finding that was handled shows here too. */
  const handledNotice = () => {
    const handled = handledRow.rows.find((row) => handledRow.markAt(row.id));
    if (!handled || !undoHandled) return null;
    return (
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        {handledRow.markAt(handled.id)}
        <Text tagName="span" font="mono" size="xsmall" breakBehavior="anywhere">
          {handled.key}
        </Text>
        {undoButton(handled)}
      </Row>
    );
  };

  const renderDetails = (finding: QaFindingRow) => {
    const { source, target, showWhitespace, canShowWhitespace } = textsOf(finding);
    const mqm = finding.mqm?.scored ? finding.mqm : undefined;
    const fromReviewer = mqm?.origin === "reviewer";
    const status = finding.status ?? "open";
    const tone = findingTone(finding);
    const canReviewFinding = canPromote && status !== "resolved" && !finding.needsRecheck;
    const canChangeMqm = canReviewFinding && status === "open" && Boolean(mqm);
    const canAnnotate = Boolean(mqm) && canReviewFinding;
    const annotating = store.isAnnotating(finding.id);
    const tokens = finding.relatedTokens ?? [];
    const completedAt = lastCompletedByProject?.[finding.projectId];
    const message = findingDisplayMessage(finding, intl);
    return (
      <QaFindingPanel
        title={qaCheckLabel(finding.checkType, intl)}
        icon={<FindingIcon finding={finding} />}
        tone={tone}
        position={{ index: activeIndex, count: findings.length }}
        findingId={finding.id}
        beside={beside}
        glides={panelGlides}
        onMove={step}
        onClose={() => openFinding(null)}
        failure={
          (failedId === finding.id ? failure.notice : null) ??
          done.markAt(detailsPlace(finding.id)) ??
          (beside ? null : handledNotice())
        }
        footer={
          <>
            <Button render={renderReviewLink(finding)} size="sm">
              {intl.formatMessage(m.review)}
            </Button>
            {status === "open" &&
            finding.checkType === "guideline" &&
            finding.reasoningAvailable &&
            finding.passageId ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={explainFinding.isPending}
                onClick={() => explainFinding.start(finding.id)}
              >
                {explainFinding.isPending && explainFinding.input === finding.id
                  ? intl.formatMessage(qaGuidelineMessages.explaining)
                  : intl.formatMessage(qaGuidelineMessages.explain)}
              </Button>
            ) : null}
            {canReviewFinding && status === "ignored" ? (
              <Button
                variant="outline"
                size="sm"
                disabled={review.isPending}
                onClick={() => {
                  review.start({ id: finding.id, status: "open" });
                }}
              >
                {intl.formatMessage(m.undo)}
              </Button>
            ) : null}
            {canReviewFinding && status === "open" && !fromReviewer ? (
              <QaIgnoreMenu
                trigger={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={review.isPending || bulkRun.isRunning}
                  >
                    {intl.formatMessage(m.ignore)}
                    <CaretDownIcon data-icon="inline-end" />
                  </Button>
                }
                onIgnore={(value) => ignoreOne(finding.id, value)}
                onOther={() => {
                  failure.clear();
                  store.startIgnore(finding.id);
                }}
              />
            ) : null}
            {canAnnotate || canShowWhitespace ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={mqmPending}
                      aria-label={intl.formatMessage(mqmMessages.moreActions)}
                    />
                  }
                >
                  <DotsThreeIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canShowWhitespace ? (
                    <DropdownMenuItem onClick={() => store.toggleWhitespaceGroup(finding.id)}>
                      {intl.formatMessage(showWhitespace ? m.hideWhitespace : m.showWhitespace)}
                    </DropdownMenuItem>
                  ) : null}
                  {canAnnotate ? (
                    <DropdownMenuItem
                      onClick={() => {
                        selection.clear();
                        store.startAnnotate(finding.id);
                      }}
                    >
                      {intl.formatMessage(mqmMessages.markError)}
                    </DropdownMenuItem>
                  ) : null}
                  {canChangeMqm ? (
                    <DropdownMenuItem onClick={() => store.startClassify(finding.id)}>
                      {intl.formatMessage(mqmMessages.reclassify)}
                    </DropdownMenuItem>
                  ) : null}
                  {canChangeMqm && mqm?.origin === "automatic" && mqm.classified ? (
                    <DropdownMenuItem
                      onClick={() => classify.start({ id: finding.id, values: "reset" })}
                    >
                      {intl.formatMessage(mqmMessages.resetClassification)}
                    </DropdownMenuItem>
                  ) : null}
                  {canChangeMqm && fromReviewer ? (
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() =>
                        removeAnnotation.start({
                          finding,
                          restoreAnchorId:
                            findings.find(
                              (row) =>
                                row.id !== finding.id &&
                                row.mqm?.scored &&
                                segmentId(row) === segmentId(finding),
                            )?.id ?? null,
                        })
                      }
                    >
                      {intl.formatMessage(mqmMessages.removeError)}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        }
      >
        <Text size="small" weight="medium" breakBehavior="anywhere" preserveWhitespace>
          {message}
        </Text>
        {finding.passageText ? <GuidelinePassage text={finding.passageText} /> : null}
        <Rows spacing="0.5u">
          <Text size="xsmall" weight="medium" tone="subtle">
            {intl.formatMessage(m.source)}
          </Text>
          <QaText
            text={source}
            translations={tone === "settled" ? undefined : [target]}
            tokens={tokens}
            tone={tone}
            visibleWhitespace={showWhitespace}
          />
        </Rows>
        <Rows spacing="0.5u">
          <Text size="xsmall" weight="medium" tone="subtle">
            <Language locale={finding.targetLocale} />
          </Text>
          {annotating ? (
            <QaMqmSelectableText
              text={finding.targetText}
              locale={finding.targetLocale}
              selection={selection}
              className="-mx-1 rounded-md bg-background px-1"
            />
          ) : (
            <QaText
              text={target}
              overLimit={findingLimit(finding)?.over}
              source={tone === "settled" ? undefined : source}
              tokens={tokens}
              tone={tone}
              lang={contentLang(finding.targetLocale)}
              visibleWhitespace={showWhitespace}
            />
          )}
        </Rows>
        {mqm && store.isClassifying(finding.id) ? (
          <QaMqmErrorForm
            mode="classify"
            targetText={finding.targetText}
            locale={finding.targetLocale}
            initial={{
              dimension: mqm.dimension ?? "accuracy",
              subcategory: mqm.subcategory,
              severity: mqm.severity,
            }}
            pending={classify.isPending}
            onCancel={() => store.closeMqmForms()}
            onSubmit={(values) => classify.start({ id: finding.id, values })}
            onReset={
              mqm.origin === "automatic" && mqm.classified
                ? () => classify.start({ id: finding.id, values: "reset" })
                : undefined
            }
          />
        ) : null}
        {store.isIgnoring(finding.id)
          ? ignoreForm(() =>
              review.start({ id: finding.id, status: "ignored", reason: store.reason }),
            )
          : null}
        {annotating ? (
          <QaMqmErrorForm
            mode="annotate"
            targetText={finding.targetText}
            locale={finding.targetLocale}
            selection={selection}
            pending={annotate.isPending}
            onCancel={() => store.closeMqmForms()}
            onSubmit={(values) =>
              annotate.start({
                anchorId: finding.id,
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
        <DescriptionList layout="inline" labelWidth="narrow">
          <DescriptionItem label={intl.formatMessage(originalMessages.key)} mono>
            <SearchMatch text={finding.key} />
          </DescriptionItem>
          {finding.sourcePath ? (
            <DescriptionItem label={intl.formatMessage(originalMessages.file)} mono>
              {finding.sourcePath}
            </DescriptionItem>
          ) : null}
          {finding.projectName ? (
            <DescriptionItem label={intl.formatMessage(originalMessages.project)}>
              {finding.projectName}
            </DescriptionItem>
          ) : null}
          {completedAt ? (
            <DescriptionItem label={intl.formatMessage(originalMessages.checked)}>
              <ExactTime value={completedAt} />
            </DescriptionItem>
          ) : null}
          {mqm ? (
            <DescriptionItem label={intl.formatMessage(originalMessages.score)}>
              {[
                intl.formatMessage(mqmMessages.scoreImpact, {
                  severity: mqmSeverityLabel(mqm.severity, intl),
                  points: mqm.points,
                }),
                mqm.dimension ? mqmDimensionLabel(mqm.dimension, intl) : null,
                mqm.subcategory ? mqmSubcategoryLabel(mqm.subcategory, intl) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </DescriptionItem>
          ) : null}
          {finding.issueIdentifier ? (
            <DescriptionItem label={intl.formatMessage(originalMessages.query)}>
              {renderQueryLink({
                issueIdentifier: finding.issueIdentifier,
                className: "underline underline-offset-2",
              })}
            </DescriptionItem>
          ) : null}
          {finding.linearIssue ? (
            <DescriptionItem label={intl.formatMessage(originalMessages.linearIssue)}>
              <a
                href={finding.linearIssue.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
              >
                {finding.linearIssue.identifier}
              </a>
            </DescriptionItem>
          ) : null}
          {finding.jiraIssue ? (
            <DescriptionItem label={intl.formatMessage(originalMessages.jiraIssue)}>
              <a
                href={finding.jiraIssue.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
              >
                {finding.jiraIssue.identifier}
              </a>
            </DescriptionItem>
          ) : null}
          {finding.ignoreReason ? (
            <DescriptionItem label={intl.formatMessage(m.ignored)}>
              {finding.ignoreReason}
            </DescriptionItem>
          ) : null}
        </DescriptionList>
        <Row spacing="1u" wrap="wrap" constrainChildren={false}>
          {mqm && mqm.origin !== "automatic" ? (
            <Badge variant="outline">
              {intl.formatMessage(fromReviewer ? mqmMessages.originReviewer : mqmMessages.originAi)}
            </Badge>
          ) : null}
          {mqm?.classified && !fromReviewer ? (
            <Badge variant="outline">{intl.formatMessage(mqmMessages.reclassified)}</Badge>
          ) : null}
          {mqm?.charge && mqm.charge !== "charged" ? (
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
          {status !== "open" ? (
            <StatusBadge status={status === "resolved" ? "done" : "stopped"}>
              {intl.formatMessage(m[status])}
            </StatusBadge>
          ) : null}
          {finding.needsRecheck ? (
            <Badge variant="outline">{intl.formatMessage(m.needsRecheckBadge)}</Badge>
          ) : null}
        </Row>
        {renderCheckSetting?.(finding)}
        {canReviewFinding && !finding.mqm?.scored ? (
          <Text size="xsmall" tone="subtle">
            {intl.formatMessage(mqmMessages.markErrorNeedsScoring)}
          </Text>
        ) : null}
      </QaFindingPanel>
    );
  };

  const bulkBar = canPromote ? (
    <SelectionBar
      count={selected.length}
      total={eligible.length}
      scope={hasMore ? "loaded" : "list"}
      onSelectAll={() => store.selectAll(eligible.map((f) => f.id))}
      onClear={() => store.clearSelection()}
      failure={bulkFailure.notice}
      result={bulkResult}
      note={
        store.isBulkIgnoring && selected.length
          ? ignoreForm(() => ignoreSelected(store.reason))
          : null
      }
      progress={
        bulkRun.progress
          ? {
              label: intl.formatMessage(
                bulkRun.action === "ignore" ? m.bulkIgnoring : m.bulkPromoting,
              ),
              ...bulkRun.progress,
              isStopping: bulkRun.isStopping,
              onStop: bulkRun.progress.total > BULK_REVIEW_BATCH_SIZE ? bulkRun.stop : undefined,
            }
          : null
      }
    >
      {promotable.length ? (
        <SelectionBarAction
          icon={<QueriesIcon />}
          onClick={() => void promoteMany(promotable.map((f) => f.id))}
        >
          {intl.formatMessage(m.createSelected, { count: promotable.length })}
        </SelectionBarAction>
      ) : null}
      {renderSendMenus?.({
        linearFindingIds: sendableToLinear.map((f) => f.id),
        jiraFindingIds: sendableToJira.map((f) => f.id),
        disabled: bulkRun.isRunning,
        failure: bulkFailure,
        onSent: (findingIds, result) => {
          startBulk();
          bulkResult.show(result);
          store.setManySelected(findingIds, false);
          void actions.refresh();
        },
      })}
      <QaIgnoreMenu
        trigger={
          <SelectionBarAction icon={<MinusCircleIcon />} tone="warning" opensMenu>
            {intl.formatMessage(m.ignoreSelected, { count: selected.length })}
          </SelectionBarAction>
        }
        onIgnore={ignoreSelected}
        onOther={() => store.startBulkIgnore()}
      />
    </SelectionBar>
  ) : null;

  return (
    <Rows
      spacing="1.5u"
      onPointerDownCapture={() => {
        byPointerRef.current = true;
      }}
      onKeyDownCapture={() => {
        byPointerRef.current = false;
      }}
    >
      {failedId === active?.id ? null : failure.notice}
      <Grid columns={beside ? ["fill", "23rem"] : 1} spacing="2u" alignY="start">
        <Rows spacing="1.5u" minWidth="0">
          {/* Clipped, not hidden: hidden would stop the bar below from sticking. */}
          <div
            ref={listRef}
            role="group"
            aria-label={intl.formatMessage(originalMessages.listLabel)}
            className="overflow-clip rounded-xl border border-border bg-card"
          >
            {canPromote && eligible.length ? (
              <Box background="faint" border="bottom" paddingX="1.5u" paddingY="1u">
                <Label size="xsmall" weight="medium">
                  <Checkbox
                    disabled={bulkRun.isRunning}
                    checked={
                      selected.length === eligible.length ||
                      (selected.length > 0 && "indeterminate")
                    }
                    onCheckedChange={(checked) =>
                      checked ? store.selectAll(eligible.map((f) => f.id)) : store.clearSelection()
                    }
                  />
                  {intl.formatMessage(m.selectAllOpen, { count: eligible.length })}
                </Label>
              </Box>
            ) : null}
            {groups.map(([severity, rows]) => (
              <Box key={severity} tagName="section">
                <Box background="faint" border="bottom" paddingX="1.5u" paddingY="0.5u">
                  <Text tagName="span" size="xsmall" weight="medium" tone="content">
                    {intl.formatMessage(severity === "error" ? m.errorsFilter : m.warningsFilter)}
                    {hasMore ? null : ` ${intl.formatNumber(rows.length)}`}
                  </Text>
                </Box>
                <Box border="bottom">
                  <Rows
                    role="list"
                    aria-label={intl.formatMessage(
                      severity === "error" ? m.errorsFilter : m.warningsFilter,
                    )}
                    spacing="0"
                    dividers
                  >
                    {rows.map(renderRow)}
                  </Rows>
                </Box>
              </Box>
            ))}
          </div>
          <QaListFooter
            shownCount={shownCount}
            total={total}
            hasMore={hasMore}
            isLoadingMore={isLoadingMore}
            onLoadMore={onLoadMore}
          />
          {bulkBar}
        </Rows>
        {active ? renderDetails(active) : null}
      </Grid>
    </Rows>
  );
});

/** The list's row for a finding. */
function rowElement(list: HTMLElement | null, id: string | null) {
  return id ? (list?.querySelector(`[data-finding="${CSS.escape(id)}"]`) ?? null) : null;
}

/**
 * Fades rows out and closes the gap they leave. They stay folded until the returned function runs,
 * which gives them back if the list still has them.
 */
async function foldAway(rows: readonly (Element | null)[]) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const animations = rows.flatMap((row) => {
    if (!row) return [];
    const from = { height: `${row.getBoundingClientRect().height}px`, opacity: 1 };
    const to = { height: "0px", paddingBlock: "0px", opacity: 0 };
    return [
      row.animate(still ? [{ opacity: 1 }, { opacity: 0 }] : [from, to].map(clip), {
        duration: FOLD_MS,
        easing: "cubic-bezier(0.23, 1, 0.32, 1)",
        fill: "forwards",
      }),
    ];
  });
  await Promise.allSettled(animations.map((animation) => animation.finished));
  return () => animations.forEach((animation) => animation.cancel());
}

const clip = (frame: Keyframe): Keyframe => ({ ...frame, overflow: "clip" });
/** `--duration-move` and `--ease-out-quint`, which the animation API can't read from CSS. */
const FOLD_MS = 200;

/** The element that scrolls the row: the app's page area, or the document. */
function scrollParent(row: Element): Element {
  for (let node = row.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return document.scrollingElement ?? document.documentElement;
}

const BULK_REVIEW_BATCH_SIZE = 100;
const IGNORE_REASONS = [m.ignoreFalsePositive, m.ignoreIntentional, m.ignoreBrandTerm];

/** Spaces that are easy to miss: non-breaking, tabs, line breaks, doubled or at the edges. */
function hasNotableWhitespace(text: string) {
  return /[\u00a0\t\r\n]| {2}|^\s|\s$/.test(text);
}

function QaIgnoreMenu({
  trigger,
  onIgnore,
  onOther,
}: {
  trigger: ReactElement;
  onIgnore: (reason: string) => void;
  onOther: () => void;
}) {
  const intl = useIntl();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger} />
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
