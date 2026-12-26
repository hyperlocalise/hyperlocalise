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
import type { ReactNode, RefObject } from "react";
import { XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Estimate } from "@/components/ui/estimate";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { contentLang } from "@/lib/i18n/content-language";
import { cn } from "@/lib/primitives/cn";
import type { MqmSpan } from "@/packages/qa/reviewing-findings/qa-mqm-error-form";
import {
  mqmDimensionLabel,
  mqmSeverityLabel,
  mqmSubcategoryLabel,
} from "@/packages/qa/setting-checks/mqm-label";

import type { SampleError, SampleString } from "./sample";
import { sampleStringTextMessages as messages } from "./sample-string-text.messages";

/** The spans to underline, in order. One that starts inside another is left out. */
function separateSpans(spans: readonly MqmSpan[]) {
  const shown: MqmSpan[] = [];
  for (const span of [...spans].sort((a, b) => a.spanStart - b.spanStart)) {
    if (span.spanStart >= (shown.at(-1)?.spanEnd ?? 0)) shown.push(span);
  }
  return shown;
}

/** A translation with the words of its errors underlined. With `textRef`, words can be selected. */
export function SampleTranslation({
  string,
  locale,
  selected = null,
  textRef,
  size = "medium",
}: {
  string: Pick<SampleString, "target" | "errors">;
  locale: string;
  /** Words that are selected for the next error. */
  selected?: MqmSpan | null;
  textRef?: RefObject<HTMLParagraphElement | null>;
  size?: "small" | "medium";
}) {
  const { target, errors } = string;
  const marked = errors.flatMap(({ spanStart, spanEnd }) =>
    spanStart === null || spanEnd === null ? [] : [{ spanStart, spanEnd }],
  );
  const parts: ReactNode[] = [];
  let from = 0;
  for (const { spanStart, spanEnd } of separateSpans(selected ? [selected] : marked)) {
    parts.push(
      target.slice(from, spanStart),
      <mark
        key={spanStart}
        className="rounded-sm bg-destructive-muted text-foreground underline decoration-destructive decoration-wavy underline-offset-4"
      >
        {target.slice(spanStart, spanEnd)}
      </mark>,
    );
    from = spanEnd;
  }
  parts.push(target.slice(from));
  return (
    // oxlint-disable-next-line hyperlocalise/no-raw-html -- The words people select are read from this element.
    <p
      ref={textRef}
      dir="auto"
      lang={contentLang(locale)}
      tabIndex={textRef ? 0 : undefined}
      className={cn(
        "whitespace-pre-wrap wrap-anywhere",
        size === "small" ? "text-sm" : "text-lg",
        textRef && "cursor-text select-text focus-visible:outline-2 focus-visible:outline-ring",
      )}
    >
      {parts}
    </p>
  );
}

const SEVERITY_TONES = {
  critical: "critical",
  major: "critical",
  minor: "warn",
  neutral: "subtle",
} as const;

/** One marked error: how bad it is, its kind, the words, and what the reviewer wrote. */
export function SampleErrorLine({
  target,
  locale,
  error,
  onRemove,
}: {
  target: string;
  locale: string;
  error: SampleError;
  onRemove?: () => void;
}) {
  const intl = useIntl();
  const kind = error.subcategory
    ? mqmSubcategoryLabel(error.subcategory, intl)
    : mqmDimensionLabel(error.dimension, intl);
  return (
    <Row spacing="1u" alignY="start" alignX="spaceBetween">
      <Rows spacing="0.5u" minWidth="0">
        <Text size="small" breakBehavior="word">
          <Text tagName="span" size="inherit" weight="medium" tone={SEVERITY_TONES[error.severity]}>
            {mqmSeverityLabel(error.severity, intl)}
          </Text>
          {" · "}
          {kind}
          {error.spanStart === null || error.spanEnd === null ? null : (
            <>
              {" · "}
              <bdi lang={contentLang(locale)}>{target.slice(error.spanStart, error.spanEnd)}</bdi>
            </>
          )}
        </Text>
        {error.comment ? (
          <Text size="small" lang="" breakBehavior="word">
            {error.comment}
          </Text>
        ) : null}
      </Rows>
      {onRemove ? (
        <Button
          size="icon-xs"
          variant="quiet"
          aria-label={intl.formatMessage(messages.removeError)}
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      ) : null}
    </Row>
  );
}

/** Says why a string is in the sample when chance didn't pick it. */
export function RiskyNote({ estimate }: { estimate: number }) {
  return (
    <Text tagName="span" size="xsmall" tone="subtle">
      <FormattedMessage
        {...messages.risky}
        values={{ estimate: <Estimate value={estimate} precision="exact" /> }}
      />
    </Text>
  );
}
