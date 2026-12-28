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
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { messageChipMessages as messages } from "./message-chip.messages";
import { searchMatchClassName } from "./search-match";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

/** What a chip stands for. Each kind has its own colour. */
export type MessageChipKind =
  /** A value filled in later, such as `{name}`. */
  | "variable"
  /** A plural or select block with all its forms. */
  | "form"
  /** An opening or closing tag, or formatting the file hides, such as `HT#1`. */
  | "tag";

/**
 * The chip colours, for text drawn outside React, such as in the editor. Use `MessageChip`
 * everywhere else. No kind has the colour of a status, and blue marks glossary terms.
 */
export const messageChipTones = {
  variable: "border-category-2-border bg-category-2-muted text-category-2",
  form: "border-category-3-border bg-category-3-muted text-category-3",
  tag: "border-category-4-border bg-category-4-muted text-category-4",
  problem: "border-destructive-border bg-destructive-muted text-destructive",
} as const satisfies Record<MessageChipKind | "problem", string>;

/**
 * - `missingFromTranslation`: the source has it and the translation doesn't.
 * - `notInSource`: the translation has it and the source doesn't.
 * - `named`: the text beside it already says what is wrong.
 */
export type MessageChipProblem = "missingFromTranslation" | "notInSource" | "named";

/**
 * A placeholder or a tag inside a source text or a translation: something people keep as it is.
 * Red only means that it is missing or broken. For a whole text, use `MessageText`, which finds the
 * placeholders and tags in it.
 */
export function MessageChip({
  kind,
  problem,
  hint,
  isSearchMatch = false,
  children,
}: {
  kind: MessageChipKind;
  problem?: MessageChipProblem;
  /** What the chip is short for, shown when it is hovered. */
  hint?: string;
  /** A search found it. */
  isSearchMatch?: boolean;
  children: ReactNode;
}) {
  const reason = problem && problem !== "named" ? messages[problem] : undefined;
  const chip = (
    <span
      // The braces of a placeholder keep their order in right-to-left text.
      dir="ltr"
      data-slot="message-chip"
      data-kind={kind}
      data-problem={problem}
      data-search-match={isSearchMatch || undefined}
      className={cn(
        "mx-px box-decoration-clone rounded-md border px-1 py-px font-mono text-xs [unicode-bidi:isolate]",
        messageChipTones[problem ? "problem" : kind],
        isSearchMatch && [searchMatchClassName, "rounded-md"],
      )}
    >
      {/* Not selectable, so it isn't copied with the text. */}
      {reason ? (
        <span className="sr-only select-none">
          <FormattedMessage {...reason} />{" "}
        </span>
      ) : null}
      {children}
    </span>
  );
  if (!reason && !hint) {
    return chip;
  }
  return (
    <Tooltip>
      <TooltipTrigger render={chip} />
      <TooltipContent>{reason ? <FormattedMessage {...reason} /> : hint}</TooltipContent>
    </Tooltip>
  );
}
