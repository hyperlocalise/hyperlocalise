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

import { Box } from "@/components/ui/layout/box";
import { contentLang } from "@/lib/i18n/content-language";
import { cn } from "@/lib/primitives/cn";
import {
  charactersOverLimit,
  lastCharactersStart,
} from "@/packages/strings/describing-strings/translation-length";
import { ContentEditorCharacterMeter } from "@/packages/strings/describing-strings/character-meter";
import { OverLimitMark } from "@/packages/strings/showing-messages/over-limit-mark";
import { stringLength } from "@/packages/strings/describing-strings/length-limit";

/** Lets the marks behind a text box show through it. */
export const PLURAL_FIELD_OVER_MARKS = "relative bg-transparent";

/**
 * The field of one plural form with the room it has left. Each form counts by itself, because
 * people only see one of them. The letters after the limit are marked behind the text box, which
 * can't mark its own text: `fieldClassName` gives both the same text and padding, and the box itself
 * needs `PLURAL_FIELD_OVER_MARKS`.
 */
export function PluralFormLimit({
  value,
  locale,
  maxLength,
  fieldClassName,
  children,
}: {
  value: string;
  /** The language of the translation. */
  locale: string;
  maxLength?: number | null;
  /** The classes of the text box that set its text, padding, wrapping and background. */
  fieldClassName: string;
  children: ReactNode;
}) {
  if (!maxLength) {
    return children;
  }
  const over = charactersOverLimit(value, maxLength, "icu");
  const overStart = lastCharactersStart(value, over);
  return (
    <Box minWidth="0" flexSize="grow">
      <Box position="relative">
        <div
          aria-hidden
          dir="auto"
          lang={contentLang(locale)}
          className={cn(
            fieldClassName,
            "pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap text-transparent",
          )}
        >
          {value.slice(0, overStart)}
          {over > 0 ? <OverLimitMark hideText>{value.slice(overStart)}</OverLimitMark> : null}
        </div>
        {children}
      </Box>
      <Box display="flex" alignX="end" paddingTop="0.25u">
        <ContentEditorCharacterMeter
          count={stringLength(value, "icu")}
          maxLength={maxLength}
          bar={false}
        />
      </Box>
    </Box>
  );
}
