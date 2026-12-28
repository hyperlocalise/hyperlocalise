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
import { ArrowRightIcon } from "@phosphor-icons/react";
import { Fragment, useMemo, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { diffWords, type WordDiffPart } from "@/lib/primitives/diff-words";

import { changedTextMessages as messages } from "./changed-text.messages";

/** The two marks, for text that is drawn outside React. Use `ChangedText` everywhere else. */
export const changedTextMarks = {
  removed:
    "rounded-sm bg-destructive-muted box-decoration-clone text-destructive line-through decoration-1",
  added:
    "rounded-sm bg-success-muted box-decoration-clone text-foreground underline decoration-1 underline-offset-2",
} as const;

/** With less than this share of the longer text in common, marked words read as a jumble. */
const MIN_SHARED = 0.3;

export type ChangedTextProps = {
  /** Null or empty when there was nothing before. */
  before: string | null | undefined;
  /** Null or empty when nothing is left. */
  after: string | null | undefined;
  /** The language of both texts, to tell its words apart. */
  locale?: string;
  /** For a date, number, status or list: shows the old and new value whole, not word by word. */
  whole?: boolean;
  /** One side only, for a table that has a column for each version. */
  show?: "both" | "before" | "after";
  /** Draws each piece of text, to show its placeholders and tags as chips. */
  renderText?: (text: string) => ReactNode;
};

/**
 * Old and new text in one place: removed words are red and struck through, added words are green
 * and underlined. When the two share little or nothing it shows the old text, an arrow and the new text.
 * It takes its size, language and direction from the text around it.
 */
export function ChangedText({
  before,
  after,
  locale,
  whole = false,
  show = "both",
  renderText = (text) => text,
}: ChangedTextProps) {
  const oldText = before ?? "";
  const newText = after ?? "";
  const { parts, replaced } = useMemo(
    () => changeParts(oldText, newText, locale, whole),
    [oldText, newText, locale, whole],
  );

  if (show === "both" && replaced) {
    return (
      <>
        <Mark kind="removed" isolate>
          {renderText(oldText)}
        </Mark>
        <ArrowRightIcon
          aria-hidden
          className="mx-1.5 inline size-icon align-baseline text-muted-foreground rtl:rotate-180"
        />
        <Mark kind="added" isolate>
          {renderText(newText)}
        </Mark>
      </>
    );
  }

  const hidden = show === "before" ? "added" : show === "after" ? "removed" : null;
  return parts.map((part, index) =>
    part.kind === hidden ? null : part.kind === "same" ? (
      <Fragment key={index}>{renderText(part.text)}</Fragment>
    ) : (
      <Mark key={index} kind={part.kind}>
        {renderText(part.text)}
      </Mark>
    ),
  );
}

/** The words that changed, or both texts whole when one replaces the other. */
function changeParts(
  before: string,
  after: string,
  locale: string | undefined,
  whole: boolean,
): { parts: WordDiffPart[]; replaced: boolean } {
  if (!before || !after || before === after) {
    return { parts: diffWords(before, after, locale), replaced: false };
  }
  const parts = whole ? [] : diffWords(before, after, locale);
  const shared = parts
    .filter((part) => part.kind === "same")
    .reduce((total, part) => total + letterCount(part.text), 0);
  if (shared > 0 && shared >= Math.max(letterCount(before), letterCount(after)) * MIN_SHARED) {
    return { parts, replaced: false };
  }
  return {
    parts: [
      { kind: "removed", text: before },
      { kind: "added", text: after },
    ],
    replaced: true,
  };
}

/** Letters and digits, so spaces and commas in common don't count. */
function letterCount(text: string) {
  return text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
}

function Mark({
  kind,
  isolate = false,
  children,
}: {
  kind: "removed" | "added";
  /** Keeps old before new when both are in a right-to-left language on a left-to-right page. */
  isolate?: boolean;
  children: ReactNode;
}) {
  const { locale } = useIntl();
  const Tag = kind === "removed" ? "del" : "ins";
  return (
    <Tag
      data-slot="changed-text"
      className={cn("relative", changedTextMarks[kind], isolate && "[unicode-bidi:isolate]")}
    >
      {/* Most screen readers don't announce del and ins. Not selectable, so it isn't copied. */}
      <span dir="auto" lang={locale} className="sr-only select-none">
        <FormattedMessage {...messages[kind]} />{" "}
      </span>
      {children}
    </Tag>
  );
}
