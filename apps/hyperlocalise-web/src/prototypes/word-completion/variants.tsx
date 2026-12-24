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
import {
  BookOpenTextIcon,
  BracketsCurlyIcon,
  DatabaseIcon,
  FolderIcon,
} from "@phosphor-icons/react";
import type { EditorView } from "@tiptap/pm/view";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Kbd } from "@/components/ui/kbd";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { cn } from "@/lib/primitives/cn";

import { accept, cycle, type CompletionState } from "./completion-plugin";
import type { Suggestion } from "./suggest";

export type VariantProps = { view: EditorView; state: CompletionState };

const ORIGINS = {
  glossary: { Icon: BookOpenTextIcon, name: "Glossary" },
  memory: { Icon: DatabaseIcon, name: "Memory" },
  ai: { Icon: UnicornIcon, name: "AI" },
  placeholder: { Icon: BracketsCurlyIcon, name: "Placeholder" },
  project: { Icon: FolderIcon, name: "Project" },
};

function Origin({ suggestion }: { suggestion: Suggestion }) {
  const { Icon, name } = ORIGINS[suggestion.origin];
  return (
    <span dir="ltr" className="flex items-center gap-1 text-xs text-muted-foreground">
      <Icon className="size-3.5" />
      {name}
      {suggestion.detail ? <span className="tabular-nums">· {suggestion.detail}</span> : null}
    </span>
  );
}

const directionOf = (view: EditorView) =>
  getComputedStyle(view.dom.querySelector("p") ?? view.dom).direction;

export const LIST_ID = "word-completion-list";

/** A list under the word being typed. */
export function ListVariant({ view, state }: VariantProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const update = () => {
      const list = ref.current;
      if (!list || view.isDestroyed) return;
      const word = view.coordsAtPos(state.from, 1);
      const line = view.coordsAtPos(state.to, -1);
      const rtl = directionOf(view) === "rtl";
      const { offsetWidth: width, offsetHeight: height } = list;
      const left = rtl ? word.right - width + 12 : word.left - 12;
      const below = line.bottom + 6;
      setPlace({
        left: Math.max(8, Math.min(left, window.innerWidth - width - 8)),
        top: below + height > window.innerHeight - 8 ? word.top - height - 6 : below,
      });
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [state, view]);

  if (state.suggestions.length === 0) return null;
  const typedLength = state.to - state.from;
  return createPortal(
    <div
      ref={ref}
      id={LIST_ID}
      role="listbox"
      dir={directionOf(view)}
      aria-label="Word suggestions"
      className="fixed z-popover min-w-56 rounded-xl border border-border bg-popover/95 p-1 text-popover-foreground shadow-floating backdrop-blur-xl"
      style={place ?? { visibility: "hidden", left: 0, top: 0 }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {state.suggestions.map((suggestion, index) => (
        <div
          key={suggestion.text}
          id={`${LIST_ID}-${index}`}
          role="option"
          aria-selected={index === state.index}
          className={cn(
            "flex cursor-pointer items-center justify-between gap-6 rounded-lg px-2 py-1.5",
            index === state.index ? "bg-accent" : "hover:bg-accent-muted",
          )}
          onClick={() => accept(view, index)}
        >
          <span dir="auto" className="text-sm whitespace-pre">
            <span className="font-semibold">{suggestion.text.slice(0, typedLength)}</span>
            {suggestion.text.slice(typedLength)}
          </span>
          <Origin suggestion={suggestion} />
        </div>
      ))}
    </div>,
    document.body,
  );
}

/** A row of words under the open string that keeps its place, also with nothing to offer. */
export function StripVariant({ view, state }: VariantProps) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    // The grid's own row is wide enough for five words; a translation cell is not.
    const row = view.dom.closest<HTMLElement>("[data-segment-row]");
    const field = row ?? view.dom.parentElement?.parentElement;
    if (!field) return;
    const element = document.createElement("div");
    if (row) element.style.gridColumn = "1 / -1";
    field.append(element);
    setSlot(element);
    return () => element.remove();
  }, [view]);

  if (!slot) return null;
  return createPortal(
    <div
      dir={directionOf(view)}
      role="group"
      aria-label="Word suggestions"
      className="flex h-9 items-center gap-1 overflow-hidden border-t border-border-faint px-1"
      onMouseDown={(event) => event.preventDefault()}
    >
      {state.suggestions.length === 0 ? (
        <span className="px-2 text-xs text-muted-foreground">Words appear here as you type</span>
      ) : (
        <>
          <Kbd>Tab</Kbd>
          {state.suggestions.map((suggestion, index) => {
            const { Icon, name } = ORIGINS[suggestion.origin];
            return (
              <button
                key={suggestion.text}
                type="button"
                tabIndex={-1}
                aria-pressed={index === state.index}
                title={[name, suggestion.detail].filter(Boolean).join(" · ")}
                className={cn(
                  "flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm text-foreground",
                  index === state.index
                    ? "bg-background text-primary shadow-resting"
                    : "hover:bg-accent-muted",
                )}
                onClick={() => cycle(view, 1, index)}
              >
                <Icon className="size-3.5 text-muted-foreground" />
                <span dir="auto">{suggestion.text}</span>
              </button>
            );
          })}
        </>
      )}
    </div>,
    slot,
  );
}
