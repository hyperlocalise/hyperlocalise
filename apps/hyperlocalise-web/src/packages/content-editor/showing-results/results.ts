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
import { announce } from "@ui-sdk/core";
import { makeAutoObservable, observableRef } from "mobx";
import { toast } from "sonner";

import type { SelectionResult } from "@/components/ui/selection-result";

/** Long enough to read a count. */
const SHOWN_MS = 4000;
/** With a second line, such as what an import left alone. */
const SHOWN_WITH_DETAIL_MS = 8000;

const PAGE = "";

/**
 * What worked in the open file, so that it shows where people did it: on one string, or under the
 * toolbar for an action on many strings or the whole file. A string that is not on screen says it
 * under the toolbar, and a toast says it once the editor itself is gone. A new result replaces the
 * last one. It goes away by itself, unless it has `reasons`, or an `action` such as Undo under the
 * toolbar.
 */
export class ContentEditorResults {
  shown: { place: string; result: SelectionResult } | null = null;
  /** How many places on screen can show each string's result, and the page's. */
  private readonly places = new Map<string, number>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    makeAutoObservable<this, "places" | "timer">(
      this,
      { places: false, timer: false, shown: observableRef, onString: false, hasPlace: false },
      { autoBind: true },
    );
  }

  /** Called by a place while it is on screen. Returns how to take it off again. */
  addPlace(segmentId: string = PAGE) {
    this.places.set(segmentId, (this.places.get(segmentId) ?? 0) + 1);
    return () => {
      const left = (this.places.get(segmentId) ?? 1) - 1;
      if (left > 0) this.places.set(segmentId, left);
      else this.places.delete(segmentId);
    };
  }

  hasPlace(segmentId: string) {
    return this.places.has(segmentId);
  }

  onString(segmentId: string) {
    return this.shown?.place === segmentId ? this.shown.result : undefined;
  }

  get onPage() {
    return this.onString(PAGE);
  }

  showOnString(segmentId: string | undefined, result: SelectionResult) {
    this.show(segmentId ?? PAGE, result);
  }

  showOnPage(result: SelectionResult) {
    this.show(PAGE, result);
  }

  /** What was done to the ticked strings: on the string when it was one, else on the page. */
  showOnStrings(segmentIds: readonly string[], result: SelectionResult) {
    this.show(segmentIds.length === 1 ? segmentIds[0]! : PAGE, result);
  }

  /** Something to know that is no failure, such as filters that were cleared to find a string. */
  tellOnPage(text: string, action?: SelectionResult["action"]) {
    this.show(PAGE, { reasons: [text], action }, true);
  }

  clear() {
    clearTimeout(this.timer);
    this.shown = null;
  }

  private show(target: string, result: SelectionResult, goesAway = false) {
    this.clear();
    // A string that is not on screen can't say it.
    const place = this.hasPlace(target) ? target : PAGE;
    const { title = "", detail, reasons = [], action } = result;
    if (!this.hasPlace(place)) {
      if (!title) {
        toast.warning(reasons.join(" "), { action });
        return;
      }
      const description = [detail, ...reasons].filter(Boolean).join(" ") || undefined;
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- The editor is closed, so there is no place left in it.
      toast.success(title, { description, action });
      return;
    }
    this.shown = { place, result };
    announce([title, detail, ...reasons].filter(Boolean).join(" "));
    // On a string it covers the next one, so there it goes away with its action too.
    const covers = place !== PAGE;
    if (goesAway || (reasons.length === 0 && (covers || !action))) {
      const isLong = Boolean(detail || action) || reasons.length > 0;
      this.timer = setTimeout(() => this.clear(), isLong ? SHOWN_WITH_DETAIL_MS : SHOWN_MS);
    }
  }
}
