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
import { Fragment, type ReactNode } from "react";

import { diffWords } from "@/lib/primitives/diff-words";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

/** Above this share of changed characters the marks say nothing, so none are drawn. */
const DIFFERENCE_MARK_MAX_SHARE = 0.5;

/**
 * A match's text with the words that differ from the current text marked: its source, so a
 * translator sees what to change after using a fuzzy match, or its translation, to compare with
 * theirs. Neighbouring changed words share one mark, and a text that differs almost everywhere is
 * left plain. With a language, words are split by its rules.
 */
export function highlightTmDifferences(
  matchText: string,
  currentText: string,
  locale?: string,
): ReactNode {
  const parts = diffWords(currentText, matchText, locale).filter((part) => part.kind !== "removed");
  const changedLength = parts
    .filter((part) => part.kind === "added")
    .reduce((total, part) => total + part.text.trim().length, 0);
  if (
    changedLength === 0 ||
    changedLength > matchText.replace(/\s+/g, "").length * DIFFERENCE_MARK_MAX_SHARE
  ) {
    return <MessageText text={matchText} />;
  }

  // Runs of changed words, with the spaces between them, become one mark.
  const runs: { changed: boolean; text: string }[] = [];
  parts.forEach((part, index) => {
    const isSpaceBetweenChanges =
      part.kind !== "added" &&
      !part.text.trim() &&
      parts[index - 1]?.kind === "added" &&
      parts[index + 1]?.kind === "added";
    const changed = (part.kind === "added" && Boolean(part.text.trim())) || isSpaceBetweenChanges;
    const last = runs.at(-1);
    if (last && last.changed === changed) {
      last.text += part.text;
    } else {
      runs.push({ changed, text: part.text });
    }
  });
  return runs.map((run, index) => {
    if (!run.changed) {
      return <MessageText key={index} text={run.text} />;
    }
    // Spaces at the edges stay outside the mark, so it covers only the words.
    const [, leading = "", words = "", trailing = ""] =
      /^(\s*)([\s\S]*?)(\s*)$/.exec(run.text) ?? [];
    return (
      <Fragment key={index}>
        {leading}
        <mark className="rounded-xs bg-warning-muted text-foreground" data-tm-difference="">
          <MessageText text={words} />
        </mark>
        {trailing}
      </Fragment>
    );
  });
}
