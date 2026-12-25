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
import { makeAutoObservable, observable, observableRef } from "mobx";
import { createContext, useContext } from "react";
import { toast } from "sonner";

import type { FailureNoticeAction } from "@/components/ui/failure-notice";
import { ContentEditorResults } from "@/packages/content-editor/showing-results/results";

export type ContentEditorFailure = {
  /** What was not done, starting with "Couldn't". */
  title: string;
  /** Why it failed and how to fix it. */
  reason?: string;
  action?: FailureNoticeAction;
  /** The string it is about, when it shows above the list instead of under that string. */
  segmentId?: string;
};

const PAGE = "";

/** The text of an error, for `ContentEditorFailure.reason`. */
export const failureReason = (error: unknown) =>
  error instanceof Error ? error.message : undefined;

/**
 * What went wrong in the open file, so that it shows next to where it went wrong: under one string,
 * or above the list for an action on many strings or the whole file. A string that is not on screen
 * says it above the list, and a toast says it once the editor itself is gone.
 */
export class ContentEditorFailures {
  private readonly strings = observable.map<string, ContentEditorFailure>({}, { deep: false });
  page: ContentEditorFailure | null = null;
  /** What worked, with `useContentEditorResults`. */
  readonly results = new ContentEditorResults();
  /** How many notices on screen can show each string's failure, and the page's. */
  private readonly places = new Map<string, number>();

  constructor() {
    makeAutoObservable<this, "places" | "strings">(
      this,
      {
        places: false,
        strings: false,
        results: false,
        page: observableRef,
        onString: false,
        hasPlace: false,
        attempt: false,
      },
      { autoBind: true },
    );
  }

  /** Called by a notice while it is on screen. Returns how to take it off again. */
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
    return this.strings.get(segmentId);
  }

  showOnString(segmentId: string, failure: ContentEditorFailure) {
    if (this.hasPlace(segmentId)) this.strings.set(segmentId, failure);
    else this.showOnPage({ ...failure, segmentId });
  }

  showOnPage(failure: ContentEditorFailure) {
    if (this.hasPlace(PAGE)) this.page = failure;
    else toast.error(failure.title, { description: failure.reason, action: failure.action });
  }

  /** Runs an action on one string, and says under it why it failed. Resolves either way. */
  async attempt(segmentId: string, title: string, run: () => unknown) {
    this.clearString(segmentId);
    try {
      await run();
    } catch (error) {
      this.showOnString(segmentId, { title, reason: failureReason(error) });
    }
  }

  clearString(segmentId: string) {
    this.strings.delete(segmentId);
  }

  clearPage() {
    this.page = null;
  }

  reset() {
    this.strings.clear();
    this.page = null;
    this.results.clear();
  }
}

export const ContentEditorFailuresContext = createContext<ContentEditorFailures | null>(null);

/** Without an editor around it there is no place to show anything, so toasts say it. */
const failuresWithoutPlaces = new ContentEditorFailures();

export const useContentEditorFailures = () =>
  useContext(ContentEditorFailuresContext) ?? failuresWithoutPlaces;
