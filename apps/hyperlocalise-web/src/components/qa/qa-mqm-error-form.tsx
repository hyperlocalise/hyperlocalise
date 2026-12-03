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
import { useEffect, useId, useRef, useState } from "react";
import { useIntl, type IntlShape } from "react-intl";
import { XIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  locateMqmSpan,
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
  if (severity === "minor") return "text-warning-foreground";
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

/**
 * Marks a new MQM error in a translation (`mode: "annotate"`) or changes a finding's
 * classification (`mode: "classify"`). Reviewers pick the words by selecting them in the
 * translation or by typing them, then choose the error type, an optional detail and severity.
 */
export function QaMqmErrorForm({
  mode,
  targetText,
  initial,
  pending,
  onSubmit,
  onCancel,
  onReset,
}: {
  mode: "annotate" | "classify";
  targetText: string;
  initial?: Partial<Pick<QaMqmFormValues, "dimension" | "subcategory" | "severity">>;
  pending: boolean;
  onSubmit: (values: QaMqmFormValues) => void;
  onCancel: () => void;
  /** Shown for an automatic finding a reviewer reclassified. */
  onReset?: () => void;
}) {
  const intl = useIntl();
  const id = useId();
  const textRef = useRef<HTMLParagraphElement>(null);
  const [dimension, setDimension] = useState<MqmDimension>(initial?.dimension ?? "accuracy");
  const [subcategory, setSubcategory] = useState<MqmSubcategory | null>(
    initial?.subcategory ?? null,
  );
  const [severity, setSeverity] = useState<MqmSeverity>(initial?.severity ?? "minor");
  const [span, setSpan] = useState<{ spanStart: number; spanEnd: number } | null>(null);
  const [typedWords, setTypedWords] = useState("");
  const [comment, setComment] = useState("");

  const annotating = mode === "annotate";
  const typedNotFound = typedWords.trim() !== "" && !span;

  // Reading the selection on pointer and key release keeps the marked words in step with what
  // the reviewer highlights, without listening to every selection change on the page.
  useEffect(() => {
    if (!annotating) return;
    const element = textRef.current;
    if (!element) return;
    const capture = () => {
      const offsets = selectionOffsetsWithin(element, targetText);
      if (!offsets || offsets === "outside") return;
      setSpan(offsets);
      setTypedWords(targetText.slice(offsets.spanStart, offsets.spanEnd));
    };
    element.addEventListener("mouseup", capture);
    element.addEventListener("keyup", capture);
    element.addEventListener("touchend", capture);
    return () => {
      element.removeEventListener("mouseup", capture);
      element.removeEventListener("keyup", capture);
      element.removeEventListener("touchend", capture);
    };
  }, [annotating, targetText]);

  function changeTypedWords(value: string) {
    setTypedWords(value);
    setSpan(value.trim() ? locateMqmSpan(targetText, value) : null);
  }

  function clearSpan() {
    setSpan(null);
    setTypedWords("");
    textRef.current?.ownerDocument.getSelection()?.removeAllRanges();
  }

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

  return (
    <form
      className="flex flex-col gap-4 rounded-md border border-border/60 bg-background p-4"
      aria-labelledby={`${id}-title`}
      onSubmit={(event) => {
        event.preventDefault();
        if (typedNotFound) return;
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
        // A dropdown's popup renders outside the form; its Escape only closes the popup.
        if (event.key === "Escape" && event.currentTarget.contains(event.target as Node)) {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      {annotating ? (
        <div className="flex flex-col gap-2">
          <p id={`${id}-title`} className="text-sm font-medium">
            {intl.formatMessage(m.markErrorTitle)}
          </p>
          <p
            ref={textRef}
            dir="auto"
            tabIndex={0}
            aria-describedby={`${id}-hint`}
            className="cursor-text rounded-md bg-muted/50 px-3 py-2 text-sm whitespace-pre-wrap break-words select-text focus-visible:outline-2 focus-visible:outline-ring"
          >
            {span ? (
              <>
                {targetText.slice(0, span.spanStart)}
                <mark className="rounded-sm bg-destructive/15 text-foreground underline decoration-destructive decoration-wavy underline-offset-4">
                  {targetText.slice(span.spanStart, span.spanEnd)}
                </mark>
                {targetText.slice(span.spanEnd)}
              </>
            ) : (
              targetText
            )}
          </p>
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {intl.formatMessage(m.selectHint)}
          </p>
          <Field>
            <FieldLabel htmlFor={`${id}-words`}>{intl.formatMessage(m.markedWords)}</FieldLabel>
            <div className="flex gap-2">
              <Input
                id={`${id}-words`}
                value={typedWords}
                onChange={(event) => changeTypedWords(event.target.value)}
                aria-invalid={typedNotFound || undefined}
                maxLength={500}
              />
              {typedWords ? (
                <Button type="button" variant="ghost" size="sm" onClick={clearSpan}>
                  <XIcon data-icon="inline-start" />
                  {intl.formatMessage(m.clearSelection)}
                </Button>
              ) : null}
            </div>
            <FieldDescription
              aria-live="polite"
              className={cn(typedNotFound && "text-destructive")}
            >
              {typedNotFound
                ? intl.formatMessage(m.selectionOutside)
                : span
                  ? intl.formatMessage(m.markedText, {
                      text: targetText.slice(span.spanStart, span.spanEnd),
                    })
                  : intl.formatMessage(m.wholeSegment)}
            </FieldDescription>
          </Field>
        </div>
      ) : (
        <p id={`${id}-title`} className="text-sm font-medium">
          {intl.formatMessage(m.reclassify)}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${id}-dimension`}>{intl.formatMessage(m.dimension)}</FieldLabel>
          <Select
            value={dimension}
            onValueChange={(value) => changeDimension(value as MqmDimension)}
          >
            <SelectTrigger id={`${id}-dimension`} className="w-full">
              <SelectValue>{mqmDimensionLabel(dimension, intl)}</SelectValue>
            </SelectTrigger>
            <SelectContent className="max-w-sm">
              {mqmDimensions.map((value) => (
                <SelectItem
                  key={value}
                  value={value}
                  label={mqmDimensionLabel(value, intl)}
                  className="items-start py-2 [&>:first-child]:w-full [&>:first-child]:min-w-0 [&>:first-child]:shrink [&>:first-child]:whitespace-normal"
                >
                  <div className="flex min-w-0 flex-col gap-0.5 text-start">
                    <span className="font-medium">{mqmDimensionLabel(value, intl)}</span>
                    <span className="text-pretty text-xs leading-5 text-muted-foreground">
                      {mqmDimensionHelp(value, intl)}
                    </span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>{mqmDimensionHelp(dimension, intl)}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-subcategory`}>{intl.formatMessage(m.subcategory)}</FieldLabel>
          <Select
            value={subcategory ?? NO_SUBCATEGORY}
            onValueChange={(value) =>
              setSubcategory(value === NO_SUBCATEGORY ? null : (value as MqmSubcategory))
            }
          >
            <SelectTrigger id={`${id}-subcategory`} className="w-full">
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
        </Field>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{intl.formatMessage(m.severity)}</legend>
        <div
          role="radiogroup"
          aria-label={intl.formatMessage(m.severity)}
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {mqmSeverities.map((value) => {
            const checked = value === severity;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={`${mqmSeverityLabel(value, intl)}, ${intl.formatMessage(m.severityPoints, { points: MQM_SEVERITY_WEIGHTS[value] })}`}
                onClick={() => setSeverity(value)}
                className={cn(
                  "flex flex-col items-start gap-0.5 rounded-md border px-3 py-2 text-start text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  checked ? "border-foreground bg-muted" : "border-border/60 hover:bg-muted/50",
                )}
              >
                <span className={cn("font-medium", mqmSeverityTextClass(value))}>
                  {mqmSeverityLabel(value, intl)}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {intl.formatMessage(m.severityPoints, { points: MQM_SEVERITY_WEIGHTS[value] })}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          {intl.formatMessage(severityMessages[`${severity}Help`])}
        </p>
      </fieldset>

      {annotating ? (
        <Field>
          <FieldLabel htmlFor={`${id}-comment`}>{intl.formatMessage(m.comment)}</FieldLabel>
          <Input
            id={`${id}-comment`}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder={intl.formatMessage(m.commentPlaceholder)}
            maxLength={1000}
          />
        </Field>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={pending || typedNotFound}>
          {intl.formatMessage(annotating ? m.addError : m.saveClassification)}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {intl.formatMessage(m.cancel)}
        </Button>
        {onReset ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ms-auto"
            disabled={pending}
            onClick={onReset}
          >
            {intl.formatMessage(m.resetClassification)}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
