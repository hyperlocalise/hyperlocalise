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
import { makeAutoObservable } from "mobx";

import type {
  LivePreviewLayoutMessage,
  LivePreviewString,
} from "@/lib/visual-context/live-preview-protocol";

/**
 * `waiting` is a window whose page has not greeted the editor yet, also between two pages of the
 * website; `connecting` is a page that is checking the session.
 */
export type LivePreviewStatus = "idle" | "waiting" | "connecting" | "connected";

/** Why there is no live preview, or none any more. */
export type LivePreviewProblem =
  | "popupBlocked"
  | "windowClosed"
  | "windowLost"
  | "notAuthorized"
  | "unavailable"
  | "otherProject"
  | "otherVersion";

/** What the editor knows about the staging page in the live preview window. */
export class LivePreviewStore {
  status: LivePreviewStatus = "idle";
  problem: LivePreviewProblem | null = null;
  /** The page has not answered for a while: it may not run the SDK. */
  isSlow = false;
  /** The strings the page shows, once it is connected. */
  strings: readonly LivePreviewString[] | null = null;
  /** The page's id of the string being edited, when the page shows it. */
  activeId: string | null = null;
  /** The layout check of the draft on the page now. */
  layout: LivePreviewLayoutMessage | null = null;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  /** In how many places the page shows the string being edited. */
  get activeCount() {
    return this.strings?.find(({ id }) => id === this.activeId)?.count ?? 0;
  }

  /** The places that show the draft: those split by formatting keep the page's own text. */
  get draftCount() {
    return this.activeCount - (this.layout?.counts.unsupported ?? 0);
  }

  get isOpen() {
    return this.status !== "idle";
  }

  waitForPage() {
    this.reset("waiting", null);
  }

  connect() {
    this.reset("connecting", null);
  }

  finishConnecting() {
    this.status = "connected";
    this.isSlow = false;
  }

  end(problem: LivePreviewProblem | null) {
    this.reset("idle", problem);
  }

  /** The window stays open, but its page can't be used. Another page may. */
  refusePage(problem: LivePreviewProblem) {
    this.reset("waiting", problem);
  }

  markSlow() {
    if (this.status === "waiting" && !this.problem) this.isSlow = true;
  }

  showStrings(strings: readonly LivePreviewString[]) {
    this.strings = strings;
  }

  /** New texts are on their way to the page, so the last layout check no longer holds. */
  sendDraft(activeId: string | null) {
    this.activeId = activeId;
    this.layout = null;
  }

  showLayout(layout: LivePreviewLayoutMessage) {
    if (layout.id === this.activeId) this.layout = layout;
  }

  private reset(status: LivePreviewStatus, problem: LivePreviewProblem | null) {
    this.status = status;
    this.problem = problem;
    this.isSlow = false;
    this.strings = null;
    this.activeId = null;
    this.layout = null;
  }
}
