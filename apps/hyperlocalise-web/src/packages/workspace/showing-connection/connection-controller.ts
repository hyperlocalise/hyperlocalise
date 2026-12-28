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
import { reaction } from "mobx";

import type { ConnectionStore } from "./connection-store";

/** How long until the next try, and the longest wait after that. */
export const RETRY_WAITS_MS = [5_000, 10_000, 20_000, 30_000];
/** An edit normally arrives well within this. */
export const SLOW_AFTER_MS = 4_000;
/** How long "Back online" stays once every edit has arrived. */
export const BACK_FOR_MS = 4_000;
/** "Back online" doesn't wait longer than this for edits. The sign then says what holds them up. */
export const BACK_AT_MOST_MS = 10_000;

export type ConnectionProbes = {
  /** What the browser thinks. It only knows about the network cable or Wi-Fi. */
  isBrowserOnline: () => boolean;
  /** Whether our servers answer. Never rejects. */
  reachApp: () => Promise<boolean>;
  /** Whether something that doesn't depend on our servers answers. Never rejects. */
  reachInternet: () => Promise<boolean>;
  /** The connection is back: send what waits, and load what failed. */
  onBack: () => void;
};

/** Finds out whether the person can reach us, and keeps trying while they can't. */
export class ConnectionController {
  private running: Promise<void> | null = null;
  private failures = 0;
  private retry?: ReturnType<typeof setTimeout>;
  private isDisposed = false;
  private readonly stops: (() => void)[];

  constructor(
    private readonly store: ConnectionStore,
    private readonly probes: ConnectionProbes,
  ) {
    this.stops = [
      this.whileTrue(
        () => store.kept > 0 && !store.lost && !store.back,
        SLOW_AFTER_MS,
        () => store.setSlow(true),
        () => store.setSlow(false),
      ),
      this.whileTrue(
        () => store.back !== null,
        BACK_AT_MOST_MS,
        () => store.forgetBack(),
      ),
      this.whileTrue(
        () => store.back !== null && store.unsent === 0,
        BACK_FOR_MS,
        () => store.forgetBack(),
      ),
      // Only the live connection can be down, and then most of the app still works. It can also be
      // the first one back. So ask both times.
      reaction(
        () => {
          if (store.live === "offline") return "gone";
          return store.live === "online" && store.lost ? "back" : null;
        },
        (news) => {
          if (news) void this.check();
        },
        { fireImmediately: true },
      ),
    ];
  }

  /** The browser says that the network is gone or here again. */
  browserChanged() {
    if (!this.probes.isBrowserOnline() && !this.store.lost) {
      this.store.lose("offline", Date.now());
    }
    // The answer to a question from before the change says nothing about now.
    void Promise.resolve(this.running).then(() => {
      if (!this.isDisposed) return this.check();
    });
  }

  /** Asks our servers now. One question at a time. */
  check(): Promise<void> {
    this.running ??= this.ask().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  dispose() {
    this.isDisposed = true;
    clearTimeout(this.retry);
    for (const stop of this.stops) stop();
  }

  private async ask() {
    clearTimeout(this.retry);
    this.store.setNextTry(null);
    const { isBrowserOnline, reachApp, reachInternet, onBack } = this.probes;
    if (await reachApp()) {
      if (this.isDisposed) return;
      this.failures = 0;
      const wasLost = this.store.lost !== null;
      this.store.answer();
      if (wasLost) onBack();
      return;
    }
    const isOurFault = isBrowserOnline() && (await reachInternet());
    if (this.isDisposed) return;
    const wait = RETRY_WAITS_MS[Math.min(this.failures, RETRY_WAITS_MS.length - 1)]!;
    this.failures += 1;
    const now = Date.now();
    this.store.lose(isOurFault ? "outage" : "offline", now);
    this.store.setNextTry(now + wait);
    this.retry = setTimeout(() => void this.check(), wait);
  }

  /** Runs `then` once `condition` has held for `ms`, and `otherwise` when it ends. */
  private whileTrue(
    condition: () => boolean,
    ms: number,
    then: () => void,
    otherwise?: () => void,
  ) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = reaction(
      condition,
      (holds) => {
        clearTimeout(timer);
        if (holds) timer = setTimeout(then, ms);
        else otherwise?.();
      },
      { fireImmediately: true },
    );
    return () => {
      clearTimeout(timer);
      stop();
    };
  }
}
