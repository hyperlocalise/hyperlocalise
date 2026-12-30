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
/** Ledger: everything on one page, the obvious choices made, one button for all of them. */
import { useMemo, useState } from "react";
import { ArchiveIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SelectionResultNotice, useSelectionResult } from "@/components/ui/selection-result";
import { StatusBadge } from "@/components/ui/status-badge";

import { archivedCount, BOTH, GROUPS, keepAllLabel, suggestedKeep, type Group } from "./data";
import {
  AllDone,
  AnimatePresence,
  EntryFacts,
  MotionConfig,
  motion,
  MOVE,
  PageTop,
  plural,
  SourceText,
  TranslationText,
  useLanguageFilter,
} from "./shared";

type Choices = Record<string, string | null>;
const startChoices: Choices = Object.fromEntries(GROUPS.map((group) => [group.id, suggestedKeep(group)]));
// What needs a person comes first, and stays where it is once they chose.
const ORDERED = [...GROUPS].sort((a, b) => Number(suggestedKeep(a) !== null) - Number(suggestedKeep(b) !== null));

export function Ledger() {
  const [choices, setChoices] = useState(startChoices);
  const [settled, setSettled] = useState<readonly string[]>([]);
  const result = useSelectionResult();
  const open = useMemo(() => ORDERED.filter(({ id }) => !settled.includes(id)), [settled]);
  const { shown, control, locale } = useLanguageFilter(open);

  const choose = (group: Group, keep: string | null) =>
    setChoices((current) => ({ ...current, [group.id]: keep }));
  const decided = shown.filter(({ id }) => choices[id]);
  const undecided = shown.length - decided.length;
  const entries = decided.reduce((sum, group) => sum + archivedCount(group, choices[group.id]), 0);

  const apply = () => {
    const before = settled;
    const keptAll = decided.filter(({ id }) => choices[id] === BOTH).length;
    setSettled([...settled, ...decided.map(({ id }) => id)]);
    result.show({
      title: entries > 0 ? `${plural(entries, "entry", "entries")} archived` : "Translations kept",
      detail: keptAll > 0 ? `${plural(keptAll, "text")} kept all translations` : undefined,
      action: { label: "Undo", onClick: () => { setSettled(before); result.clear(); } },
    });
  };

  return (
    <MotionConfig reducedMotion="user">
      <main className="mx-auto flex max-w-6xl flex-col gap-6">
        <PageTop>{control}</PageTop>
        {shown.length === 0 ? (
          <AllDone>{locale === "all" ? "No text has more than one translation left to choose from." : "Nothing left to choose in this language."}</AllDone>
        ) : (
          <ul className="divide-y divide-border overflow-clip rounded-xl border border-border">
            <AnimatePresence initial={false} mode="popLayout">
              {shown.map((group) => (
                <LedgerRow key={group.id} group={group} keep={choices[group.id] ?? null} onKeep={(keep) => choose(group, keep)} />
              ))}
            </AnimatePresence>
          </ul>
        )}
        {shown.length > 0 || result.shown ? (
          <div role="toolbar" aria-label="Clean up" className="sticky bottom-4 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-popover px-4 py-2.5 shadow-floating">
            {result.shown ? <SelectionResultNotice result={result.shown} onDismiss={result.clear} /> : null}
            {shown.length > 0 ? (
              <>
                <span className={result.shown ? "text-sm text-muted-foreground tabular-nums" : "text-sm font-medium tabular-nums"}>
                  {plural(decided.length, "text")} decided
                </span>
                {undecided > 0 ? <StatusBadge status="waiting">{undecided === 1 ? "1 needs your choice" : `${undecided} need your choice`}</StatusBadge> : null}
                <div className="ms-auto">
                  <Button size="sm" disabled={decided.length === 0} onClick={apply}>
                    {entries > 0 || decided.length === 0 ? <><ArchiveIcon /> {entries > 0 ? `Archive ${plural(entries, "entry", "entries")}` : "Archive"}</> : "Keep them all"}
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </main>
    </MotionConfig>
  );
}

function LedgerRow({ group, keep, onKeep, ref }: { group: Group; keep: string | null; onKeep: (keep: string | null) => void; ref?: React.Ref<HTMLLIElement> }) {
  const keepsAll = keep === BOTH;
  const kept = group.candidates.find(({ id }) => id === keep) ?? null;
  return (
    <motion.li ref={ref} layout="position" exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={MOVE} className="grid gap-x-8 gap-y-3 bg-background px-4 py-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex flex-col items-start gap-1.5 md:py-1.5">
        <span className="text-sm font-medium"><SourceText group={group} /></span>
        <span className="text-xs text-muted-foreground"><Language locale={group.locale} /></span>
        {keep === null ? <span className="text-xs"><StatusBadge status="waiting">Needs your choice</StatusBadge></span> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <RadioGroup variant="menu" value={keepsAll ? BOTH : (keep ?? "")} onValueChange={onKeep} aria-label={`Translation to keep for ${group.source}`}>
          {group.candidates.map((candidate) => (
            <RadioGroupItem
              key={candidate.id}
              value={candidate.id}
              description={<EntryFacts candidate={candidate} />}
              trailing={
                kept && kept.id !== candidate.id ? (
                  <span className="flex items-center gap-1 text-muted-foreground"><ArchiveIcon aria-hidden className="size-3.5" /> Archive</span>
                ) : kept || keepsAll ? <span className="font-medium text-foreground">Keep</span> : null
              }
            >
              <TranslationText candidate={candidate} locale={group.locale} comparedTo={kept} />
            </RadioGroupItem>
          ))}
          <RadioGroupItem value={BOTH}>{keepAllLabel(group)}</RadioGroupItem>
        </RadioGroup>
      </div>
    </motion.li>
  );
}
