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
/** Queue: one text at a time, decided from the keyboard. Each choice takes effect at once. */
import { useEffect, useRef, useState } from "react";
import { ArrowUUpLeftIcon, CheckCircleIcon, CircleDashedIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Language } from "@/components/ui/language";
import { Meter } from "@/components/ui/meter";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/primitives/cn";

import { archivedCount, BOTH, GROUPS, keepAllLabel, suggestedKeep, type Group } from "./data";
import { AllDone, EntryFacts, PageTop, plural, SourceText, TranslationText, useLanguageFilter } from "./shared";

export function Queue() {
  const { shown, control, locale } = useLanguageFilter();
  const [kept, setKept] = useState<Record<string, string>>({});
  const [currentId, setCurrentId] = useState<string | null>(GROUPS[0]!.id);
  const [marked, setMarked] = useState<string | null>(suggestedKeep(GROUPS[0]!));
  const [past, setPast] = useState<{ id: string; before: string | undefined }[]>([]);
  // Only a pointer brings the next text in with a fade. Keys show it at once.
  const [byPointer, setByPointer] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const group = shown.find(({ id }) => id === currentId) ?? null;
  const doneCount = shown.filter(({ id }) => kept[id]).length;
  const archived = shown.reduce((sum, item) => sum + archivedCount(item, kept[item.id]), 0);

  const show = (next: Group | null, choices = kept) => {
    setCurrentId(next?.id ?? null);
    setMarked(next ? markFor(next, choices) : null);
  };
  const after = (id: string, choices: Record<string, string>) => {
    const start = shown.findIndex((item) => item.id === id);
    const order = [...shown.slice(start + 1), ...shown.slice(0, start)];
    return order.find((item) => !choices[item.id]) ?? null;
  };
  // Another language starts at its first open text.
  const lastLocale = useRef(locale);
  useEffect(() => {
    if (lastLocale.current === locale) return;
    lastLocale.current = locale;
    show(shown.find(({ id }) => !kept[id]) ?? null);
  });
  useEffect(() => {
    // Only the list scrolls, never the page around it.
    const row = listRef.current?.querySelector<HTMLElement>("[aria-current=true]");
    const list = row?.closest<HTMLElement>("[data-slot='scroll-area-viewport']");
    if (!row || !list) return;
    const [rowBox, listBox] = [row.getBoundingClientRect(), list.getBoundingClientRect()];
    if (rowBox.bottom > listBox.bottom - 48) list.scrollTop += rowBox.bottom - listBox.bottom + 48;
    else if (rowBox.top < listBox.top + 48) list.scrollTop -= listBox.top - rowBox.top + 48;
  }, [currentId]);

  const decide = (choice: string | null, pointer: boolean) => {
    if (!group || !choice) return;
    const choices = { ...kept, [group.id]: choice };
    setPast([...past, { id: group.id, before: kept[group.id] }]);
    setKept(choices);
    setByPointer(pointer);
    show(after(group.id, choices), choices);
  };
  const skip = (pointer: boolean) => {
    if (!group) return;
    const next = after(group.id, kept);
    if (!next) return;
    setByPointer(pointer);
    show(next);
  };
  const undo = (pointer: boolean) => {
    const last = past.at(-1);
    if (!last) return;
    const choices = { ...kept };
    if (last.before) choices[last.id] = last.before;
    else delete choices[last.id];
    setPast(past.slice(0, -1));
    setKept(choices);
    setByPointer(pointer);
    show(shown.find(({ id }) => id === last.id) ?? null, choices);
  };
  const move = (step: number) => {
    if (!group) return;
    const ids = group.candidates.map(({ id }) => id);
    const at = ids.indexOf(marked ?? "");
    setMarked(ids[at < 0 ? (step > 0 ? 0 : ids.length - 1) : (at + step + ids.length) % ids.length]!);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const onControl = (event.target as Element).closest("button, a, [role=radio]");
      const run: Record<string, () => void> = {
        arrowdown: () => move(1),
        arrowup: () => move(-1),
        b: () => decide(BOTH, false),
        s: () => skip(false),
        z: () => undo(false),
      };
      // On a button, Enter presses that button.
      if (!onControl) run.enter = () => decide(marked, false);
      const action = run[event.key.toLowerCase()];
      if (action) {
        event.preventDefault();
        action();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const isDecided = group ? kept[group.id] !== undefined : false;
  const comparedTo = group?.candidates.find(({ id }) => id === marked) ?? null;

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageTop>{control}</PageTop>
      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="order-2 flex min-w-0 flex-col gap-3 lg:order-1">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium tabular-nums">{doneCount} of {shown.length} decided</span>
            <Button size="sm" variant="quiet" disabled={past.length === 0} onClick={() => undo(true)}>
              <ArrowUUpLeftIcon /> Undo <Kbd>Z</Kbd>
            </Button>
          </div>
          <Meter value={doneCount} max={shown.length} tone="positive" animated={false} />
          <div ref={listRef} className="-mx-2">
            <ScrollArea maxHeight="screen">
              <ul className="flex flex-col gap-0.5 px-2">
                {shown.map((item) => (
                  <li key={item.id}>
                    <QueueItem group={item} choice={kept[item.id]} current={item.id === currentId} onOpen={() => { setByPointer(true); show(item); }} />
                  </li>
                ))}
              </ul>
            </ScrollArea>
          </div>
        </aside>

        <section className="order-1 min-w-0 lg:order-2" aria-live="polite">
          {group ? (
            <div key={group.id} className={cn("flex flex-col gap-6 rounded-xl border border-border p-5 sm:p-8", byPointer && "animate-in duration-enter ease-out-quint fade-in-0")}>
              <div className="flex flex-col gap-2">
                <span className="text-sm text-muted-foreground"><Language locale={group.locale} /></span>
                <h2 className="text-lg font-semibold text-balance"><SourceText group={group} /></h2>
              </div>
              <div role="radiogroup" aria-label="Translation to keep" className="flex flex-col gap-2">
                {group.candidates.map((candidate) => {
                  const isMarked = marked === candidate.id;
                  return (
                    <button
                      key={candidate.id}
                      type="button"
                      role="radio"
                      aria-checked={isMarked}
                      onClick={(event) => { setMarked(candidate.id); event.currentTarget.blur(); }}
                      className={cn(
                        "flex flex-col gap-2 rounded-xl border px-4 py-3.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                        isMarked ? "border-primary bg-primary-muted" : "border-border hover:bg-accent-muted",
                      )}
                    >
                      <span className="text-lg leading-7"><TranslationText candidate={candidate} locale={group.locale} comparedTo={comparedTo} /></span>
                      <EntryFacts candidate={candidate} />
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button disabled={!marked || marked === BOTH} onClick={() => decide(marked, true)}>
                  {marked && marked !== BOTH ? `Keep it, archive ${group.candidates.length - 1}` : "Choose one to keep"} <Kbd tone="onPrimary">↵</Kbd>
                </Button>
                <Button variant="outline" onClick={() => decide(BOTH, true)}>{keepAllLabel(group)} <Kbd>B</Kbd></Button>
                {!isDecided && after(group.id, kept) ? <Button variant="quiet" onClick={() => skip(true)}>Skip <Kbd>S</Kbd></Button> : null}
                <span className="ms-auto flex items-center gap-1.5 text-xs text-muted-foreground max-sm:hidden"><Kbd>↑</Kbd><Kbd>↓</Kbd> to choose</span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-border py-6">
              <AllDone>{plural(archived, "entry", "entries")} archived. Choose a text in the list to change it.</AllDone>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

const markFor = (group: Group, choices: Record<string, string>) => {
  const choice = choices[group.id];
  return choice === BOTH ? null : (choice ?? suggestedKeep(group));
};

function QueueItem({ group, choice, current, onOpen }: { group: Group; choice: string | undefined; current: boolean; onOpen: () => void }) {
  const kept = group.candidates.find(({ id }) => id === choice);
  return (
    <button
      type="button"
      aria-current={current}
      onClick={(event) => { onOpen(); event.currentTarget.blur(); }}
      className={cn("flex w-full items-start gap-2 rounded-lg px-2 py-2 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", current ? "bg-primary-muted" : "hover:bg-accent-muted")}
    >
      {choice ? <CheckCircleIcon weight="fill" aria-label="Decided" className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleDashedIcon aria-label="Not decided" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{group.source}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {kept ? kept.text : choice ? "All translations kept" : plural(group.candidates.length, "translation")}
        </span>
      </span>
      <span className="mt-0.5 text-xs"><Language locale={group.locale} show="code" /></span>
    </button>
  );
}
