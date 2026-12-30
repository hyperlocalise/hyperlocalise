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
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useMemo, useState, type ReactNode } from "react";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Language } from "@/components/ui/language";
import { RelativeTime } from "@/components/ui/relative-time";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/ui/status-badge";
import { WrittenBy } from "@/components/ui/written-by";
import { contentLang } from "@/lib/i18n/content-language";
import { highlightTmDifferences } from "@/packages/content-editor/reusing-translations/tm-differences";
import { MessageText } from "@/packages/strings/showing-messages/message-text";

import { GROUPS, LOCALES, type Candidate, type Group } from "./data";

export const EASE = [0.23, 1, 0.32, 1] as const;
export const MOVE = { duration: 0.2, ease: EASE };
export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

export function PageTop({ children }: { children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="max-w-2xl">
        <h1 className="text-2xl font-semibold">Several translations</h1>
        <p className="mt-1 text-sm text-pretty text-muted-foreground">
          These texts have more than one translation in the same language. Keep one and archive the
          rest. Archived entries are no longer suggested, and you can bring them back.
        </p>
      </div>
      {children}
    </header>
  );
}

export function useLanguageFilter(groups: readonly Group[] = GROUPS) {
  const [locale, setLocale] = useState("all");
  const shown = useMemo(
    () => (locale === "all" ? groups : groups.filter((group) => group.locale === locale)),
    [groups, locale],
  );
  const control = (
    <SegmentedControl value={locale} onValueChange={setLocale} aria-label="Language">
      {["all", ...LOCALES].map((value) => (
        <SegmentedControlItem key={value} value={value}>
          {value === "all" ? "All" : <Language locale={value} show="code" />}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
  return { shown, control, locale };
}

export function SourceText({ group }: { group: Group }) {
  return (
    <span lang="en" className="wrap-anywhere">
      <MessageText text={group.source} />
    </span>
  );
}

/** A translation. With `comparedTo`, the words that differ from it are amber. */
export function TranslationText({
  candidate,
  locale,
  comparedTo,
}: {
  candidate: Candidate;
  locale: string;
  comparedTo?: Candidate | null;
}) {
  return (
    <span lang={contentLang(locale)} dir="auto" className="wrap-anywhere">
      {comparedTo && comparedTo.id !== candidate.id ? (
        highlightTmDifferences(candidate.text, comparedTo.text, locale)
      ) : (
        <MessageText text={candidate.text} />
      )}
    </span>
  );
}

export function EntryFacts({ candidate, short = false }: { candidate: Candidate; short?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <StatusBadge status={candidate.status === "approved" ? "done" : "waiting"}>
        {candidate.status === "approved" ? "Approved" : "Draft"}
      </StatusBadge>
      {short ? null : <WrittenBy writer={candidate.writer} />}
      <span className="tabular-nums">
        {candidate.used === 0 ? "Never suggested" : `Suggested ${plural(candidate.used, "time")}`}
      </span>
      {short ? null : <RelativeTime value={candidate.updatedAt} />}
      <span className="font-mono text-xs wrap-anywhere">{candidate.stringKey}</span>
    </span>
  );
}

export function AllDone({ children }: { children: ReactNode }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyScene scene="rest" />
        <EmptyTitle>Every text is settled</EmptyTitle>
        <EmptyDescription>{children}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export { AnimatePresence, MotionConfig, motion };
