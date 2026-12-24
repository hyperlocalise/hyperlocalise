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
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircleIcon } from "@phosphor-icons/react";
import { announce } from "@ui-sdk/core";

export const DONE_MARK_SHOWN_MS = 2000;

/**
 * Says that an action worked, beside the control or row it changed: "Saved", "Added". It is one or
 * two words and goes away by itself, so nothing may depend on having read it. Show it with
 * `useDoneMark`. A button that saves a form says it itself, with `done` on `Button`.
 */
export function DoneMark({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);

  // A new row can land outside the part of the list that shows. It stays put when it is in view.
  useEffect(() => {
    // In braces, because some browsers return a promise, which React would take for a cleanup.
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  return (
    <span
      ref={ref}
      data-slot="done-mark"
      className="inline-flex scroll-my-6 shrink-0 animate-in items-center gap-1 align-top text-sm font-medium whitespace-nowrap text-foreground duration-feedback ease-out-quint fade-in-0"
    >
      <CheckCircleIcon weight="fill" className="size-4 shrink-0 text-success" aria-hidden />
      {children}
    </span>
  );
}

/**
 * Keeps what just worked for two seconds, and tells screen readers. Call `show` once the page has
 * the new value. When one hook serves several places, name the place: `show("Added", glossary.id)`
 * and `markAt(glossary.id)` in each row. Several rows can be new at once: give all their places. `labelAt` is for `done` on `Button`.
 */
export function useDoneMark() {
  const [done, setDone] = useState<{ label: string; places: readonly string[] } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = useCallback((label: string, place: string | readonly string[] = "") => {
    window.clearTimeout(timer.current);
    setDone({ label, places: typeof place === "string" ? [place] : place });
    announce(label);
    timer.current = window.setTimeout(() => setDone(null), DONE_MARK_SHOWN_MS);
  }, []);

  // One object until the mark changes, so callbacks can depend on it.
  return useMemo(() => {
    const labelAt = (place = "") => (done?.places.includes(place) ? done.label : null);
    return {
      show,
      labelAt,
      markAt: (place = "") => {
        const label = labelAt(place);
        return label ? <DoneMark>{label}</DoneMark> : null;
      },
    };
  }, [done, show]);
}

export type DoneMarkState = ReturnType<typeof useDoneMark>;
