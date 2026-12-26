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

/** Why nothing gets through: the person's own internet, or our servers. */
export type LostReason = "offline" | "outage";

/**
 * The connection for live updates and edits kept in the browser. `none` in a workspace without it,
 * where a save that can't be sent exists only in the open tab.
 */
export type LiveConnection = "none" | "connecting" | "online" | "offline";

/** What the sign in the header says. The numbers count edits. */
export type ConnectionState =
  | {
      kind: LostReason;
      since: number;
      /** When we try again by ourselves. Null while a try is running. */
      nextTryAt: number | null;
      /** Saved in this browser, so closing the tab loses nothing. */
      kept: number;
      /** Only in this tab: closing it loses them. */
      inTab: number;
    }
  | { kind: "paused"; kept: number }
  | { kind: "slow"; kept: number }
  | {
      kind: "back";
      /** Still on their way. */
      sending: number;
      sent: number;
      /** The server didn't take these, because someone else changed the same string for example. */
      refused: number;
    };

/** A page that was opened while nothing got through. */
type WaitingPage = { path: string; startedAt: number };

/** A page opened this long before we noticed the problem is held up by it too. */
const NOTICED_LATE_MS = 15_000;

/**
 * Whether the person can reach us, and what happens to their edits meanwhile. It only knows what
 * it is told: `ConnectionController` finds out.
 */
export class ConnectionStore {
  lost: { reason: LostReason; since: number; refusedBefore: number } | null = null;
  back: { held: number; refusedBefore: number } | null = null;
  nextTryAt: number | null = null;
  live: LiveConnection = "none";
  /** Our servers answered since the live connection dropped, so only that one is down. */
  hasAnswered = true;
  isSlow = false;
  kept = 0;
  refused = 0;
  inTab = 0;
  /** The open page can keep translations in this browser until they are sent. */
  private canKeepStrings = false;
  private hasBeenLive = false;
  private opening: WaitingPage | null = null;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  setLive({ live, kept, refused }: { live: LiveConnection; kept: number; refused: number }) {
    if (live === "offline" && this.live !== "offline") this.hasAnswered = false;
    this.live = live;
    if (live === "online") this.hasBeenLive = true;
    this.kept = kept;
    this.refused = refused;
    if (kept === 0) this.isSlow = false;
  }

  setInTab(count: number) {
    this.inTab = count;
  }

  setCanKeepStrings(canKeepStrings: boolean) {
    this.canKeepStrings = canKeepStrings;
  }

  setSlow(isSlow: boolean) {
    this.isSlow = isSlow;
  }

  lose(reason: LostReason, now: number) {
    this.lost = {
      reason,
      since: this.lost?.since ?? now,
      refusedBefore: this.lost?.refusedBefore ?? this.refused,
    };
    this.back = null;
  }

  setNextTry(at: number | null) {
    this.nextTryAt = at;
  }

  /** Our servers answered. */
  answer() {
    this.hasAnswered = true;
    this.nextTryAt = null;
    if (!this.lost) return;
    this.back = { held: this.unsent, refusedBefore: this.lost.refusedBefore };
    this.lost = null;
    this.opening = null;
  }

  forgetBack() {
    this.back = null;
  }

  openPage(path: string, now: number) {
    this.opening = { path, startedAt: now };
  }

  /** The page opened, or the person went back to the one they were on. */
  closePage() {
    this.opening = null;
  }

  /** Translations stay in this browser. Until the live connection first answered, they might not. */
  get keepsStrings() {
    return this.canKeepStrings && this.hasBeenLive;
  }

  get unsent() {
    return this.kept + this.inTab;
  }

  /** The page that can't open until the connection is back. */
  get waitingPage(): string | null {
    if (!this.lost || !this.opening) return null;
    return this.opening.startedAt >= this.lost.since - NOTICED_LATE_MS ? this.opening.path : null;
  }

  /** Null while all is well. */
  get state(): ConnectionState | null {
    const { lost, back, kept } = this;
    if (lost) {
      return {
        kind: lost.reason,
        since: lost.since,
        nextTryAt: this.nextTryAt,
        kept,
        inTab: this.inTab,
      };
    }
    if (back) {
      const refused = Math.max(0, this.refused - back.refusedBefore);
      return {
        kind: "back",
        sending: this.unsent,
        sent: Math.max(0, back.held - refused),
        refused,
      };
    }
    if (this.live === "offline" && this.hasAnswered) return { kind: "paused", kept };
    if (this.isSlow && kept > 0) return { kind: "slow", kept };
    return null;
  }
}
