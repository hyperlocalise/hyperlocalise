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
import { FormattedMessage, useIntl } from "react-intl";

import { ForwardIcon } from "@/components/ui/app-icons";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { getLocaleFlagEmoji, localeBadgeCode } from "@/lib/i18n/locales";
import { cn } from "@/lib/primitives/cn";
import { identityTintClass } from "@/lib/primitives/identity-visuals";

import { languageMessages } from "./language.messages";
import { ChipStack } from "./chip-stack";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { useTableRowSize } from "./use-table-layout";
import { VisuallyHidden } from "./visually-hidden";

/**
 * A flag emoji, drawn on every device. For the language of some content, use `Language` or
 * `LanguageFlag`, which pick the flag. Screen readers skip it, so put the name beside it.
 */
export function FlagEmoji({ children }: { children: string }) {
  return (
    <span aria-hidden className="font-flag">
      {children}
    </span>
  );
}

export type LanguageShow = "full" | "name" | "code";

/**
 * A language's flag, on its own only where its name stands beside it in another element, such as
 * the `leading` slot of a menu item. A language with no single country, such as Arabic or Catalan,
 * gets its letters on a tile in its own color. Screen readers skip it.
 */
export function LanguageFlag({ locale }: { locale: string }) {
  const flag = getLocaleFlagEmoji(locale);
  if (flag) {
    return (
      <span
        aria-hidden
        data-slot="language-flag"
        className="inline-flex w-5 shrink-0 justify-center font-flag leading-none"
      >
        {flag}
      </span>
    );
  }
  const code = localeBadgeCode(locale);
  return (
    <span
      aria-hidden
      data-slot="language-flag"
      className={cn(
        "inline-flex h-3.5 min-w-5 shrink-0 items-center justify-center rounded-[3px] px-0.5 font-sans text-2xs leading-none font-semibold tracking-normal",
        identityTintClass(code),
      )}
    >
      {code}
    </span>
  );
}

function LanguageText({
  locale,
  show,
  wraps = false,
}: {
  locale: string;
  show: LanguageShow | "flag";
  wraps?: boolean;
}) {
  const intl = useIntl();
  const name = formatLocaleDisplayName(intl, locale);

  if (show === "flag") {
    return (
      <>
        <LanguageFlag locale={locale} />
        <VisuallyHidden>{name}</VisuallyHidden>
      </>
    );
  }
  return (
    <>
      <LanguageFlag locale={locale} />
      {show === "code" ? (
        <>
          <span aria-hidden dir="ltr" className="min-w-0 truncate font-mono">
            {locale}
          </span>
          <VisuallyHidden>{name}</VisuallyHidden>
        </>
      ) : (
        <span className={cn("min-w-0", wraps ? "wrap-break-word" : "truncate")}>{name}</span>
      )}
      {show === "full" && name !== locale ? (
        <>
          {/* Keeps the words apart for copying and for screen readers. */}{" "}
          <span className="shrink-0 font-mono text-xs font-normal opacity-70">{locale}</span>
        </>
      ) : null}
    </>
  );
}

const LANGUAGE_CLASS_NAME = "inline-flex max-w-full min-w-0 items-center gap-1 align-bottom";

/**
 * A language: its flag, its name in the app's language and its code. It takes the size, weight and
 * color of the text around it. For several, use `LanguageList`.
 */
export function Language({
  locale,
  show = "full",
  wraps = false,
}: {
  /** A BCP-47 code, such as `fr-FR`. */
  locale: string;
  /**
   * `name` leaves out the code, for running text. `code` leaves out the name, for a narrow column,
   * and gives it on hover and to screen readers.
   */
  show?: LanguageShow;
  /**
   * Puts a long name on more lines instead of cutting it, for a narrow list where the end tells
   * two apart, such as Portuguese of Portugal and of Brazil.
   */
  wraps?: boolean;
}) {
  if (show !== "code") {
    return (
      <span
        data-slot="language"
        className={cn(
          LANGUAGE_CLASS_NAME,
          wraps && "items-start [&>[data-slot=language-flag]]:mt-0.5",
        )}
      >
        <LanguageText locale={locale} show={show} wraps={wraps} />
      </span>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger render={<span data-slot="language" className={LANGUAGE_CLASS_NAME} />}>
        <LanguageText locale={locale} show="code" />
      </TooltipTrigger>
      <TooltipContent>
        <LanguageText locale={locale} show="full" />
      </TooltipContent>
    </Tooltip>
  );
}

const TOOLTIP_ROWS = 10;

function MoreLanguages({ count }: { count: number }) {
  return (
    <>
      {/* Or right to left puts the plus after the number. */}
      <span aria-hidden dir="ltr">
        <FormattedMessage {...languageMessages.moreShort} values={{ count }} />
      </span>
      <VisuallyHidden>
        <FormattedMessage {...languageMessages.more} values={{ count }} />
      </VisuallyHidden>
    </>
  );
}

/** Every language of a list, on hover. */
function AllLanguages({ locales }: { locales: readonly string[] }) {
  return (
    <TooltipContent>
      <span
        className={cn(
          "flex gap-x-2.5 gap-y-1",
          // A long list as running names, or it would be taller than the screen.
          locales.length > TOOLTIP_ROWS ? "flex-wrap" : "flex-col",
        )}
      >
        {locales.map((locale) => (
          <span key={locale} className="flex min-w-0 items-center gap-1">
            <LanguageText locale={locale} show={locales.length > TOOLTIP_ROWS ? "name" : "full"} />
          </span>
        ))}
      </span>
    </TooltipContent>
  );
}

/** Several languages in a row. With a `limit`, the first few and "+3", with all of them on hover. */
export function LanguageList({
  locales,
  show = "name",
  limit,
  empty = null,
  collapses = false,
}: {
  locales: readonly string[];
  /** `flag` leaves out everything but the flags, for a small mark. The names show on hover. */
  show?: LanguageShow | "flag";
  /** How many to show before "+3". One more than that is shown rather than "+1". */
  limit?: number;
  /** What to say when there are none, such as "All languages". */
  empty?: ReactNode;
  /**
   * For a column of a table: codes on chips that slide under each other as the column gets narrow.
   * The width decides how many there are, so it takes no `show` or `limit`.
   */
  collapses?: boolean;
}) {
  // A compact row has one line.
  const isOneLine = useTableRowSize() === "compact";
  if (locales.length === 0) {
    return empty ? <span data-slot="language-list">{empty}</span> : null;
  }
  if (collapses) {
    return (
      <Tooltip>
        <TooltipTrigger render={<span data-slot="language-list" className="flex w-full min-w-0" />}>
          <ChipStack
            chips={locales.map((locale) => ({
              id: locale,
              content: <LanguageText locale={locale} show="code" />,
            }))}
            renderCount={(count) => <MoreLanguages count={count} />}
          />
        </TooltipTrigger>
        <AllLanguages locales={locales} />
      </Tooltip>
    );
  }
  const visible =
    limit === undefined || locales.length <= limit + 1 ? locales : locales.slice(0, limit);
  const hiddenCount = locales.length - visible.length;
  const isShort = show === "code" || show === "flag";
  const items = visible.map((locale) => (
    <span
      key={locale}
      className={cn("inline-flex items-center gap-1", isShort ? "shrink-0" : "max-w-full min-w-0")}
    >
      <LanguageText locale={locale} show={show} />
    </span>
  ));

  if (hiddenCount === 0 && !isShort) {
    return (
      <span
        data-slot="language-list"
        className={cn(
          "inline-flex max-w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 align-bottom",
          isOneLine && "sm:flex-nowrap",
        )}
      >
        {items}
      </span>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            data-slot="language-list"
            className={cn(
              "inline-flex max-w-full min-w-0 items-center gap-y-0.5 align-bottom",
              show === "flag" ? "gap-x-1" : "gap-x-2",
              // Names can be cut off, but "f…" is no code.
              limit === undefined || isShort ? "flex-wrap" : "overflow-hidden",
              isOneLine && "sm:flex-nowrap",
            )}
          />
        }
      >
        {items}
        {hiddenCount > 0 ? (
          <span className="shrink-0 tabular-nums">
            <MoreLanguages count={hiddenCount} />
          </span>
        ) : null}
      </TooltipTrigger>
      <AllLanguages locales={locales} />
    </Tooltip>
  );
}

/** What is translated into what: the source, an arrow, and one or more targets. */
export function LanguageRoute({
  source,
  targets,
  show = "name",
  limit,
}: {
  source: string | null | undefined;
  targets: readonly string[];
  show?: LanguageShow;
  limit?: number;
}) {
  return (
    <span
      data-slot="language-route"
      className="inline-flex max-w-full min-w-0 items-center gap-1.5 align-bottom"
    >
      {source ? <Language locale={source} show={show} /> : null}
      {source && targets.length > 0 ? (
        <ForwardIcon aria-hidden className="size-icon shrink-0 opacity-70" />
      ) : null}
      <LanguageList locales={targets} show={show} limit={limit} />
    </span>
  );
}
