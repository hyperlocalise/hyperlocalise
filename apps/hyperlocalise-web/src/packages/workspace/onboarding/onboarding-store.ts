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
import { makeAutoObservable, observableRef } from "mobx";

import type { OnboardingFlow, OnboardingStep } from "./onboarding-flow";
import type { OnboardingTipStorage } from "./onboarding-tip-storage";

/** Switching between the same two things this many times in a session earns a nudge. */
export const DEFAULT_ONBOARDING_SWITCH_THRESHOLD = 4;

export type OnboardingStoreOptions = {
  /** Flows known from the start; surfaces can add theirs later with `registerFlows`. */
  flows?: readonly OnboardingFlow[];
  storage: OnboardingTipStorage;
  /** Switches between one pair before {@link OnboardingStore.recordSwitch} offers a nudge. */
  switchThreshold?: number;
  /** Tip id of a pair's nudge, which shows once per pair: `nudge:<a>+<b>` by default. */
  nudgeTipId?: (pair: readonly [string, string]) => string;
};

/** A nudge waiting for an answer. `pair` is sorted; `to` is the one switched to last. */
export type OnboardingNudge = {
  tipId: string;
  scope: string;
  pair: readonly [string, string];
  from: string;
  to: string;
};

type ActiveFlow = { flowId: string; stepIndex: number };

function defaultNudgeTipId([first, second]: readonly [string, string]) {
  return `nudge:${first}+${second}`;
}

/**
 * Which tips someone has seen, the flow on screen and the nudge waiting for an answer.
 * Every tip, flow and nudge shows at most once: ending one marks its id seen.
 *
 * Synchronous and React-free, so a surface can own one (the content editor keeps it on
 * its orchestrator as `guidance`) and test it without rendering.
 */
export class OnboardingStore {
  /** Tips marked seen since the store was created. */
  private seenTips: ReadonlySet<string> = new Set();
  /** What storage said about each tip asked about, so each is read once. */
  private readonly storedTips = new Map<string, boolean>();
  active: ActiveFlow | null = null;
  nudge: OnboardingNudge | null = null;
  private flows: ReadonlyMap<string, OnboardingFlow>;
  private readonly storage: OnboardingTipStorage;
  private readonly switchThreshold: number;
  private readonly nudgeTipId: (pair: readonly [string, string]) => string;
  /** Switch counts by scope and pair, for this session only. */
  private readonly switchCounts = new Map<string, number>();

  constructor({
    flows = [],
    storage,
    switchThreshold = DEFAULT_ONBOARDING_SWITCH_THRESHOLD,
    nudgeTipId = defaultNudgeTipId,
  }: OnboardingStoreOptions) {
    this.flows = new Map(flows.map((flow) => [flow.id, flow]));
    this.storage = storage;
    this.switchThreshold = switchThreshold;
    this.nudgeTipId = nudgeTipId;
    makeAutoObservable<
      this,
      | "seenTips"
      | "storedTips"
      | "readStoredTip"
      | "flows"
      | "storage"
      | "switchThreshold"
      | "nudgeTipId"
      | "switchCounts"
    >(
      this,
      {
        seenTips: observableRef,
        active: observableRef,
        nudge: observableRef,
        storedTips: false,
        // Plain reads, so observers track `seenTips` through them.
        hasSeen: false,
        listSeenTips: false,
        readStoredTip: false,
        flows: observableRef,
        storage: false,
        switchThreshold: false,
        nudgeTipId: false,
        switchCounts: false,
      },
      { autoBind: true },
    );
  }

  /**
   * Adds flows, replacing any with the same id. A surface registers its flows where it
   * draws them, so the store itself needs no UI (a card's content is a component).
   */
  registerFlows(flows: readonly OnboardingFlow[]) {
    const next = new Map(this.flows);
    for (const flow of flows) next.set(flow.id, flow);
    this.flows = next;
  }

  hasSeen(tipId: string): boolean {
    return this.seenTips.has(tipId) || this.readStoredTip(tipId);
  }

  /** Storage only changes through `markSeen`, which updates `seenTips`, so a cache is safe. */
  private readStoredTip(tipId: string) {
    let seen = this.storedTips.get(tipId);
    if (seen === undefined) {
      seen = this.storage.hasSeen(tipId);
      this.storedTips.set(tipId, seen);
    }
    return seen;
  }

  markSeen(tipId: string) {
    if (this.hasSeen(tipId)) {
      return;
    }
    this.seenTips = new Set([...this.seenTips, tipId]);
    this.storage.markSeen(tipId);
  }

  /** Tips marked seen since the store was created; observable, for syncing them elsewhere. */
  get sessionSeenTips(): ReadonlySet<string> {
    return this.seenTips;
  }

  /** Every tip known seen: those storage remembers and those marked since. */
  listSeenTips(): string[] {
    return [...new Set([...(this.storage.listSeen?.() ?? []), ...this.seenTips])];
  }

  /**
   * Counts tips seen elsewhere (another browser, through the account) as seen here, and
   * remembers them in storage. A flow on screen that was seen elsewhere closes.
   */
  syncSeen(tipIds: Iterable<string>) {
    const added = [...tipIds].filter((tipId) => !this.hasSeen(tipId));
    if (added.length > 0) {
      this.seenTips = new Set([...this.seenTips, ...added]);
      for (const tipId of added) this.storage.markSeen(tipId);
    }
    if (this.active && added.includes(this.active.flowId)) {
      this.active = null;
    }
    if (this.nudge && added.includes(this.nudge.tipId)) {
      this.nudge = null;
    }
  }

  get activeFlow(): OnboardingFlow | null {
    return this.active ? (this.flows.get(this.active.flowId) ?? null) : null;
  }

  get activeStep(): OnboardingStep | null {
    const flow = this.activeFlow;
    return flow && this.active ? (flow.steps[this.active.stepIndex] ?? null) : null;
  }

  get stepIndex() {
    return this.active?.stepIndex ?? 0;
  }

  get stepCount() {
    return this.activeFlow?.steps.length ?? 0;
  }

  get isFirstStep() {
    return this.stepIndex === 0;
  }

  get isLastStep() {
    return this.stepIndex >= this.stepCount - 1;
  }

  isActive(flowId: string) {
    return this.active?.flowId === flowId;
  }

  /**
   * Starts a flow that hasn't been seen, when no other flow is on screen. Returns
   * whether it started.
   */
  startFlow(flowId: string): boolean {
    if (this.active || this.hasSeen(flowId)) {
      return false;
    }
    return this.show(flowId);
  }

  /** Starts a flow again on request (a "Take the tour" item), over any flow on screen. */
  replayFlow(flowId: string): boolean {
    return this.show(flowId);
  }

  private show(flowId: string) {
    const flow = this.flows.get(flowId);
    if (!flow || flow.steps.length === 0) {
      return false;
    }
    this.active = { flowId, stepIndex: 0 };
    return true;
  }

  next() {
    if (!this.active) {
      return;
    }
    if (this.isLastStep) {
      this.complete();
      return;
    }
    this.active = { ...this.active, stepIndex: this.active.stepIndex + 1 };
  }

  back() {
    if (this.active && this.active.stepIndex > 0) {
      this.active = { ...this.active, stepIndex: this.active.stepIndex - 1 };
    }
  }

  /** Ends the flow as finished and starts its `continueWith` flow, if unseen. */
  complete() {
    const flow = this.activeFlow;
    if (!flow) {
      return;
    }
    this.markSeen(flow.id);
    this.active = null;
    if (flow.continueWith) {
      this.startFlow(flow.continueWith);
    }
  }

  /** Ends the flow without finishing it; it doesn't come back on its own. */
  dismiss() {
    const flow = this.activeFlow;
    if (!flow) {
      return;
    }
    this.markSeen(flow.id);
    this.active = null;
  }

  /** The flow's Skip button: dismisses, or completes when the flow says so. */
  skip() {
    if (this.activeFlow?.skipBehavior === "complete") {
      this.complete();
    } else {
      this.dismiss();
    }
  }

  /**
   * Counts a switch between two things in one place (two tabs of a panel, say). The
   * switch that reaches the threshold for a pair whose nudge hasn't been seen sets
   * `nudge`. Returns whether it did.
   */
  recordSwitch(scope: string, from: string, to: string): boolean {
    if (from === to || this.nudge) {
      return false;
    }
    const pair = (from < to ? [from, to] : [to, from]) as [string, string];
    const tipId = this.nudgeTipId(pair);
    if (this.hasSeen(tipId)) {
      return false;
    }
    const key = `${scope}\u0000${tipId}`;
    const count = (this.switchCounts.get(key) ?? 0) + 1;
    this.switchCounts.set(key, count);
    if (count < this.switchThreshold) {
      return false;
    }
    this.switchCounts.delete(key);
    this.nudge = { tipId, scope, pair, from, to };
    return true;
  }

  /** The nudge was shown and answered (or ignored): it won't come back for that pair. */
  resolveNudge(tipId: string) {
    this.markSeen(tipId);
    if (this.nudge?.tipId === tipId) {
      this.nudge = null;
    }
  }
}
