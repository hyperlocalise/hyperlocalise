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
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { isComposing } from "@ui-sdk/core";
import { useIntl, type IntlShape } from "react-intl";
import { XIcon } from "@phosphor-icons/react";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  MQM_SEVERITY_WEIGHTS,
  mqmDimensions,
  mqmSeverities,
  mqmSubcategoriesByDimension,
  type MqmDimension,
  type MqmSeverity,
  type MqmSubcategory,
} from "@/lib/qa/mqm";
import { cn } from "@/lib/primitives/cn";

import {
  qaMqmDimensionMessages as dimensionMessages,
  qaMqmMessages as m,
  qaMqmSeverityMessages as severityMessages,
  qaMqmSubcategoryMessages as subcategoryMessages,
} from "./qa-mqm.messages";

export type QaMqmFormValues = {
  dimension: MqmDimension;
  subcategory: MqmSubcategory | null;
  severity: MqmSeverity;
  /** UTF-16 offsets in the translation; null for an error in the whole segment. */
  spanStart: number | null;
  spanEnd: number | null;
  comment: string;
};

const NO_SUBCATEGORY = "none";

/** The go-svc annotation body for a marked error: the span only when one was marked. */
export function qaMqmAnnotationBody(values: QaMqmFormValues) {
  return {
    dimension: values.dimension,
    subcategory: values.subcategory,
    severity: values.severity,
    ...(values.spanStart != null && values.spanEnd != null
      ? { spanStart: values.spanStart, spanEnd: values.spanEnd }
      : {}),
    comment: values.comment,
  };
}

export function mqmDimensionLabel(dimension: MqmDimension, intl: IntlShape) {
  return intl.formatMessage(dimensionMessages[dimension]);
}

export function mqmDimensionHelp(dimension: MqmDimension, intl: IntlShape) {
  return intl.formatMessage(dimensionMessages[`${dimension}Help`]);
}

export function mqmSubcategoryLabel(subcategory: MqmSubcategory, intl: IntlShape) {
  return intl.formatMessage(subcategoryMessages[subcategory]);
}

export function mqmSeverityLabel(severity: MqmSeverity, intl: IntlShape) {
  return intl.formatMessage(severityMessages[severity]);
}

/** Text colour of an MQM severity, matching the findings list's error and warning colours. */
export function mqmSeverityTextClass(severity: MqmSeverity) {
  if (severity === "critical" || severity === "major") return "text-destructive";
  if (severity === "minor") return "text-warning";
  return "text-muted-foreground";
}

/** Letters and digits of scripts written with spaces between words. */
const SPACED_WORD_CHAR =
  /^(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}])[\p{L}\p{N}\p{M}]$/u;

/**
 * Widens a span to whole words, so a selection that starts or ends inside a word marks the
 * whole word. Scripts written without spaces (Chinese, Japanese, Thai) keep the exact selection.
 */
export function snapToWords(text: string, spanStart: number, spanEnd: number) {
  let start = spanStart;
  let end = spanEnd;
  while (
    start > 0 &&
    SPACED_WORD_CHAR.test(text[start - 1]!) &&
    SPACED_WORD_CHAR.test(text[start]!)
  ) {
    start -= 1;
  }
  while (
    end < text.length &&
    SPACED_WORD_CHAR.test(text[end]!) &&
    SPACED_WORD_CHAR.test(text[end - 1]!)
  ) {
    end += 1;
  }
  return { spanStart: start, spanEnd: end };
}

/**
 * UTF-16 offsets of the page selection inside `container`, trimmed of surrounding spaces and
 * widened to whole words, or null when nothing inside it is selected. The container must render the translation as plain
 * text so the offsets match the stored string.
 */
export function selectionOffsetsWithin(
  container: HTMLElement,
  text: string,
): { spanStart: number; spanEnd: number } | null | "outside" {
  const selection = container.ownerDocument.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) {
    return container.contains(range.commonAncestorContainer) ? null : "outside";
  }
  const before = container.ownerDocument.createRange();
  before.selectNodeContents(container);
  before.setEnd(range.startContainer, range.startOffset);
  let spanStart = before.toString().length;
  let spanEnd = spanStart + range.toString().length;
  while (spanStart < spanEnd && /\s/.test(text[spanStart]!)) spanStart += 1;
  while (spanEnd > spanStart && /\s/.test(text[spanEnd - 1]!)) spanEnd -= 1;
  return spanEnd > spanStart ? snapToWords(text, spanStart, spanEnd) : null;
}

export type MqmSpan = { spanStart: number; spanEnd: number };

/** The words a reviewer marked in a translation, read from a text element they select in. */
export type QaMqmSpanSelection = {
  span: MqmSpan | null;
  textRef: RefObject<HTMLParagraphElement | null>;
  clear: () => void;
};

/**
 * Tracks the words a reviewer selects in `targetText`. Attach `textRef` to the element that
 * renders the text, usually `QaMqmSelectableText`. Off while `enabled` is false.
 */
export function useQaMqmSpanSelection(targetText: string, enabled = true): QaMqmSpanSelection {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [span, setSpan] = useState<MqmSpan | null>(null);

  // Reading the selection on pointer and key release keeps the marked words in step with what
  // the reviewer highlights, without listening to every selection change on the page.
  useEffect(() => {
    if (!enabled) return;
    const element = textRef.current;
    if (!element) return;
    const capture = () => {
      const offsets = selectionOffsetsWithin(element, targetText);
      if (!offsets || offsets === "outside") return;
      setSpan(offsets);
    };
    element.addEventListener("mouseup", capture);
    element.addEventListener("keyup", capture);
    element.addEventListener("touchend", capture);
    return () => {
      element.removeEventListener("mouseup", capture);
      element.removeEventListener("keyup", capture);
      element.removeEventListener("touchend", capture);
    };
  }, [enabled, targetText]);

  return {
    span,
    textRef,
    clear: () => {
      setSpan(null);
      textRef.current?.ownerDocument.getSelection()?.removeAllRanges();
    },
  };
}

/** A translation the reviewer selects words in, with the marked words underlined. */
export function QaMqmSelectableText({
  text,
  selection,
  className,
  describedBy,
}: {
  text: string;
  selection: QaMqmSpanSelection;
  className?: string;
  describedBy?: string;
}) {
  const { span } = selection;
  return (
    <p
      ref={selection.textRef}
      dir="auto"
      tabIndex={0}
      aria-describedby={describedBy}
      className={cn(
        "cursor-text text-sm whitespace-pre-wrap break-words select-text focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
    >
      {span ? (
        <>
          {text.slice(0, span.spanStart)}
          <mark className="rounded-sm bg-destructive-muted text-foreground underline decoration-destructive decoration-wavy underline-offset-4">
            {text.slice(span.spanStart, span.spanEnd)}
          </mark>
          {text.slice(span.spanEnd)}
        </>
      ) : (
        text
      )}
    </p>
  );
}

/**
 * Marks a new MQM error in a translation (`mode: "annotate"`) or changes a finding's
 * classification (`mode: "classify"`). Reviewers pick the words by selecting them in the
 * translation, then choose the error type, an optional detail and severity.
 *
 * Pass `selection` when the translation is already on screen (render it with
 * `QaMqmSelectableText`); without it, the form shows the translation itself.
 */
export function QaMqmErrorForm({
  mode,
  targetText,
  selection,
  initial,
  pending,
  onSubmit,
  onCancel,
  onReset,
  className,
}: {
  mode: "annotate" | "classify";
  targetText: string;
  selection?: QaMqmSpanSelection;
  initial?: Partial<Pick<QaMqmFormValues, "dimension" | "subcategory" | "severity">>;
  pending: boolean;
  onSubmit: (values: QaMqmFormValues) => void;
  onCancel: () => void;
  /** Shown for an automatic finding a reviewer reclassified. */
  onReset?: () => void;
  className?: string;
}) {
  const intl = useIntl();
  const id = useId();
  const annotating = mode === "annotate";
  const ownSelection = useQaMqmSpanSelection(targetText, annotating && !selection);
  const marked = selection ?? ownSelection;
  const [dimension, setDimension] = useState<MqmDimension>(initial?.dimension ?? "accuracy");
  const [subcategory, setSubcategory] = useState<MqmSubcategory | null>(
    initial?.subcategory ?? null,
  );
  const [severity, setSeverity] = useState<MqmSeverity>(initial?.severity ?? "minor");
  const [comment, setComment] = useState("");

  function changeDimension(next: MqmDimension) {
    setDimension(next);
    if (
      subcategory &&
      !(mqmSubcategoriesByDimension[next] as readonly string[]).includes(subcategory)
    ) {
      setSubcategory(null);
    }
  }

  const subcategories = mqmSubcategoriesByDimension[dimension] as readonly MqmSubcategory[];
  const span = annotating ? marked.span : null;
  const points = MQM_SEVERITY_WEIGHTS[severity];

  return (
    <form
      className={cn(
        "flex w-full max-w-xl flex-col gap-3 rounded-xl border border-border-faint bg-background p-3",
        className,
      )}
      aria-labelledby={`${id}-title`}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          dimension,
          subcategory,
          severity,
          spanStart: span?.spanStart ?? null,
          spanEnd: span?.spanEnd ?? null,
          comment: comment.trim(),
        });
      }}
      onKeyDown={(event) => {
        if (isComposing(event)) return;
        // A dropdown's popup renders outside the form; its Escape only closes the popup.
        if (event.key === "Escape" && event.currentTarget.contains(event.target as Node)) {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      <VisuallyHidden tagName="p" id={`${id}-title`}>
        {intl.formatMessage(annotating ? m.markErrorTitle : m.reclassify)}
      </VisuallyHidden>
      {annotating ? (
        <Rows spacing="1u">
          {selection ? null : (
            <QaMqmSelectableText
              text={targetText}
              selection={ownSelection}
              describedBy={`${id}-hint`}
              className="rounded-md bg-muted-faint px-3 py-2"
            />
          )}
          <Row
            spacing="1u"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            textSize="xsmall"
            aria-live="polite"
          >
            <Text tagName="span" tone="subtle" size="inherit">
              {intl.formatMessage(m.marking)}
            </Text>
            {span ? (
              <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-md bg-muted px-1.5 py-0.5">
                <Text tagName="span" lineClamp={1} size="inherit">
                  {intl.formatMessage(m.markedText, {
                    text: targetText.slice(span.spanStart, span.spanEnd),
                  })}
                </Text>
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-xs"
                  className="size-4 rounded-sm"
                  aria-label={intl.formatMessage(m.clearSelection)}
                  onClick={() => marked.clear()}
                >
                  <XIcon aria-hidden className="size-3" />
                </Button>
              </span>
            ) : (
              <Box
                tagName="span"
                borderRadius="standard"
                background="muted"
                paddingX="1u"
                paddingY="0.25u"
              >
                {intl.formatMessage(m.wholeSegment)}
              </Box>
            )}
            {span ? null : (
              <Text tagName="span" id={`${id}-hint`} tone="subtle" size="inherit">
                {intl.formatMessage(m.selectHint)}
              </Text>
            )}
          </Row>
        </Rows>
      ) : (
        <Text size="xsmall" tone="subtle">
          {intl.formatMessage(m.reclassify)}
        </Text>
      )}

      <Row spacing="1u" width="auto">
        <Select value={dimension} onValueChange={(value) => changeDimension(value as MqmDimension)}>
          <SelectTrigger
            id={`${id}-dimension`}
            size="sm"
            width="fill"
            aria-label={intl.formatMessage(m.dimension)}
          >
            <SelectValue>{mqmDimensionLabel(dimension, intl)}</SelectValue>
          </SelectTrigger>
          <SelectContent width="content">
            {mqmDimensions.map((value) => (
              <SelectItem
                key={value}
                value={value}
                label={mqmDimensionLabel(value, intl)}
                description={mqmDimensionHelp(value, intl)}
              >
                {mqmDimensionLabel(value, intl)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={subcategory ?? NO_SUBCATEGORY}
          onValueChange={(value) =>
            setSubcategory(value === NO_SUBCATEGORY ? null : (value as MqmSubcategory))
          }
        >
          <SelectTrigger
            id={`${id}-subcategory`}
            size="sm"
            width="fill"
            aria-label={intl.formatMessage(m.subcategory)}
          >
            <SelectValue>
              {subcategory
                ? mqmSubcategoryLabel(subcategory, intl)
                : intl.formatMessage(m.anySubcategory)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_SUBCATEGORY} label={intl.formatMessage(m.anySubcategory)}>
              {intl.formatMessage(m.anySubcategory)}
            </SelectItem>
            {subcategories.map((value) => (
              <SelectItem key={value} value={value} label={mqmSubcategoryLabel(value, intl)}>
                {mqmSubcategoryLabel(value, intl)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Row>

      <SegmentedControl
        aria-label={intl.formatMessage(m.severity)}
        size="compact"
        value={severity}
        onValueChange={setSeverity}
      >
        {mqmSeverities.map((value) => {
          const label = mqmSeverityLabel(value, intl);
          const valuePoints = MQM_SEVERITY_WEIGHTS[value];
          return (
            <Tooltip key={value}>
              <TooltipTrigger
                render={
                  <SegmentedControlItem
                    value={value}
                    aria-label={`${label}, ${intl.formatMessage(m.severityPoints, { points: valuePoints })}`}
                  />
                }
              >
                <span className={cn(value === severity && mqmSeverityTextClass(value))}>
                  {label}
                </span>
                <span className="tabular-nums opacity-70">{valuePoints}</span>
              </TooltipTrigger>
              <TooltipContent>
                {intl.formatMessage(severityMessages[`${value}Help`])}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </SegmentedControl>

      {annotating ? (
        <Input
          id={`${id}-comment`}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder={intl.formatMessage(m.commentPlaceholder)}
          aria-label={intl.formatMessage(m.comment)}
          maxLength={1000}
          size="sm"
        />
      ) : null}

      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        {onReset ? (
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={onReset}>
            {intl.formatMessage(m.resetClassification)}
          </Button>
        ) : null}
        <Row spacing="1u" pushToEnd alignY="center" width="auto">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {intl.formatMessage(m.cancel)}
          </Button>
          <Button type="submit" size="sm" disabled={pending}>
            {intl.formatMessage(annotating ? m.addErrorWithPoints : m.saveWithPoints, {
              points,
            })}
          </Button>
        </Row>
      </Row>
    </form>
  );
}
