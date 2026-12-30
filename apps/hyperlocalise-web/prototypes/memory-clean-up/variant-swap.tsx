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
/** Swap: a dense table with a side to keep and a side to archive. A click moves a translation over. */
import { useMemo, useState } from "react";
import { ArchiveIcon, ArrowLeftIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Language } from "@/components/ui/language";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import { useSelectionResult } from "@/components/ui/selection-result";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/primitives/cn";

import { archivedCount, BOTH, GROUPS, keepAllLabel, suggestedKeep, type Candidate, type Group } from "./data";
import { AllDone, EntryFacts, MotionConfig, motion, MOVE, PageTop, plural, SourceText, TranslationText, useLanguageFilter } from "./shared";

const startChoices = Object.fromEntries(GROUPS.map((group) => [group.id, suggestedKeep(group)])) as Record<string, string | null>;
const COLUMNS = "md:grid-cols-[1rem_minmax(0,3fr)_minmax(0,4fr)_minmax(0,4fr)_5.5rem]";

export function Swap() {
  const [choices, setChoices] = useState(startChoices);
  const [ticked, setTicked] = useState<readonly string[]>(() => GROUPS.filter(({ id }) => startChoices[id]).map(({ id }) => id));
  const [settled, setSettled] = useState<readonly string[]>([]);
  const result = useSelectionResult();
  const open = useMemo(() => GROUPS.filter(({ id }) => !settled.includes(id)), [settled]);
  const { shown, control, locale } = useLanguageFilter(open);

  const ready = shown.filter(({ id }) => choices[id]);
  const chosen = ready.filter(({ id }) => ticked.includes(id));
  const entries = chosen.reduce((sum, group) => sum + archivedCount(group, choices[group.id]), 0);
  const undecided = shown.length - ready.length;

  const choose = (group: Group, keep: string | null) => {
    setChoices((current) => ({ ...current, [group.id]: keep }));
    // A choice is a decision, so the row is part of the next archive.
    setTicked((current) => (keep ? [...new Set([...current, group.id])] : current.filter((id) => id !== group.id)));
  };
  const tick = (id: string, on: boolean) => setTicked((current) => (on ? [...current, id] : current.filter((other) => other !== id)));
  const apply = () => {
    const before = { settled, ticked };
    setSettled([...settled, ...chosen.map(({ id }) => id)]);
    setTicked(ticked.filter((id) => !chosen.some((group) => group.id === id)));
    result.show({
      title: entries > 0 ? `${plural(entries, "entry", "entries")} archived` : `${plural(chosen.length, "text")} kept as they are`,
      action: { label: "Undo", onClick: () => { setSettled(before.settled); setTicked(before.ticked); result.clear(); } },
    });
  };

  return (
    <MotionConfig reducedMotion="user">
      <main className="mx-auto flex max-w-6xl flex-col gap-6">
        <PageTop>{control}</PageTop>
        {shown.length === 0 ? (
          <AllDone>{locale === "all" ? "No text has more than one translation left to choose from." : "Nothing left to choose in this language."}</AllDone>
        ) : (
          <div role="table" aria-label="Texts with several translations" className="overflow-hidden rounded-xl border border-border">
            <div role="row" className={cn("hidden gap-x-4 border-b border-border bg-muted px-4 py-2 text-xs font-medium text-muted-foreground md:grid", COLUMNS)}>
              <span role="columnheader" className="flex items-center">
                <Checkbox
                  aria-label="Select all decided texts"
                  disabled={ready.length === 0}
                  checked={chosen.length === 0 ? false : chosen.length === ready.length ? true : "indeterminate"}
                  onCheckedChange={(on) => setTicked(on === true ? ready.map(({ id }) => id) : [])}
                />
              </span>
              <span role="columnheader">Text</span>
              <span role="columnheader">Keep</span>
              <span role="columnheader">Archive</span>
              <span role="columnheader" className="sr-only">Keep all</span>
            </div>
            {shown.map((group) => (
              <SwapRow key={group.id} group={group} keep={choices[group.id] ?? null} ticked={ticked.includes(group.id)} onTick={(on) => tick(group.id, on)} onKeep={(keep) => choose(group, keep)} />
            ))}
          </div>
        )}
        <SelectionBar
          count={chosen.length}
          total={ready.length}
          onSelectAll={() => setTicked(ready.map(({ id }) => id))}
          onClear={() => setTicked([])}
          result={result}
          note={undecided > 0 ? (undecided === 1 ? "1 text needs your choice" : `${undecided} texts need your choice`) : undefined}
        >
          <SelectionBarAction icon={<ArchiveIcon />} onClick={apply}>
            {entries > 0 ? `Archive ${plural(entries, "entry", "entries")}` : "Keep them all"}
          </SelectionBarAction>
        </SelectionBar>
      </main>
    </MotionConfig>
  );
}

function SwapRow({ group, keep, ticked, onTick, onKeep }: { group: Group; keep: string | null; ticked: boolean; onTick: (on: boolean) => void; onKeep: (keep: string | null) => void }) {
  const keepsAll = keep === BOTH;
  const kept = keepsAll ? group.candidates : group.candidates.filter(({ id }) => id === keep);
  const others = keepsAll ? [] : group.candidates.filter(({ id }) => id !== keep);
  return (
    <div role="row" className={cn("grid grid-cols-[1rem_minmax(0,1fr)] gap-x-4 gap-y-2 border-b border-border px-4 py-3 last:border-b-0", COLUMNS, ticked && "bg-primary-muted")}>
      <span role="cell" className="pt-1.5"><Checkbox aria-label={`Select ${group.source}`} checked={ticked} disabled={!keep} onCheckedChange={(on) => onTick(on === true)} /></span>
      <div role="cell" className="flex min-w-0 flex-col gap-0.5 py-1 text-sm max-md:col-start-2">
        <span className="font-medium"><SourceText group={group} /></span>
        <span className="text-xs text-muted-foreground"><Language locale={group.locale} show="code" /></span>
        {keep === null ? <span className="mt-1 text-xs"><StatusBadge status="waiting">Choose one to keep</StatusBadge></span> : null}
      </div>
      {kept.length === 0 ? (
        <div role="cell" className="grid min-w-0 gap-x-4 gap-y-1 max-md:col-start-2 md:col-span-2 md:grid-cols-2">
          {others.map((candidate) => (
            <Tile key={candidate.id} candidate={candidate} group={group} open onKeep={() => onKeep(candidate.id)} />
          ))}
        </div>
      ) : (
        <>
      <div role="cell" className="flex min-w-0 flex-col gap-1 max-md:col-start-2">
        {kept.map((candidate) => (
          <Tile key={candidate.id} candidate={candidate} group={group} kept />
        ))}
      </div>
      <div role="cell" className="flex min-w-0 flex-col gap-1 max-md:col-start-2">
        {others.map((candidate) => (
          <Tile key={candidate.id} candidate={candidate} group={group} comparedTo={kept[0]} onKeep={() => onKeep(candidate.id)} />
        ))}
        {others.length === 0 ? <span className="px-3 py-1.5 text-sm text-muted-foreground">Nothing</span> : null}
      </div>
        </>
      )}
      <div role="cell" className="flex items-start justify-end max-md:col-start-2 max-md:justify-start">
        <Button size="sm" variant="quiet" onClick={() => onKeep(keepsAll ? suggestedKeep(group) : BOTH)}>{keepsAll ? "Undo" : keepAllLabel(group)}</Button>
      </div>
    </div>
  );
}

function Tile({ candidate, group, kept = false, comparedTo, open = false, onKeep }: { candidate: Candidate; group: Group; kept?: boolean; /** Nothing is chosen yet, so every translation can be. */ open?: boolean; comparedTo?: Candidate; onKeep?: () => void }) {
  const content = (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-start">
      <span className="text-sm"><TranslationText candidate={candidate} locale={group.locale} comparedTo={comparedTo} /></span>
      <EntryFacts candidate={candidate} short />
    </span>
  );
  const look = "flex w-full items-start gap-2 rounded-lg border px-3 py-1.5";
  // The same id on both sides, so a translation travels from one to the other.
  return (
    <motion.div layoutId={candidate.id} layout="position" transition={MOVE} className={cn("relative", open && "grid")}>
      {kept ? (
        <div className={cn(look, "border-border bg-background shadow-resting")}>{content}</div>
      ) : (
        <button type="button" onClick={onKeep} aria-label={`Keep ${candidate.text}`} className={cn(look, open ? "border-dashed border-input" : "border-transparent", "outline-none hover:border-border hover:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/50")}>
          {open ? null : <ArrowLeftIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground max-md:rotate-90" />}
          {content}
        </button>
      )}
    </motion.div>
  );
}
