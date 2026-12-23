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
// @vitest-environment happy-dom

import { autorun } from "mobx";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { defineOnboardingFlow, type OnboardingFlow } from "./onboarding-flow";
import { OnboardingStore } from "./onboarding-store";
import {
  createLocalOnboardingTipStorage,
  createMemoryOnboardingTipStorage,
} from "./onboarding-tip-storage";

const title = { id: "t", defaultMessage: "Title" };

const welcome = defineOnboardingFlow({
  id: "welcome",
  skipBehavior: "complete",
  continueWith: "tour",
  steps: [{ id: "pick", kind: "card", title }],
});

const tour = defineOnboardingFlow({
  id: "tour",
  steps: [
    { id: "one", kind: "coach-mark", target: "#one", title },
    { id: "two", kind: "coach-mark", target: "#two", title },
  ],
});

function createStore(seen: string[] = [], flows: OnboardingFlow[] = [welcome, tour]) {
  return new OnboardingStore({ flows, storage: createMemoryOnboardingTipStorage(seen) });
}

describe("OnboardingStore", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("walks a flow's steps and marks it seen at the end", () => {
    const store = createStore();

    expect(store.startFlow("tour")).toBe(true);
    expect(store.activeStep?.id).toBe("one");
    expect(store.isFirstStep).toBe(true);

    store.next();
    expect(store.activeStep?.id).toBe("two");
    expect(store.isLastStep).toBe(true);
    store.back();
    expect(store.activeStep?.id).toBe("one");
    store.next();
    store.next();

    expect(store.active).toBeNull();
    expect(store.hasSeen("tour")).toBe(true);
    expect(store.startFlow("tour")).toBe(false);
  });

  it("continues with the next flow when one completes, even through Skip", () => {
    const store = createStore();

    store.startFlow("welcome");
    store.skip();

    expect(store.hasSeen("welcome")).toBe(true);
    expect(store.activeFlow?.id).toBe("tour");
  });

  it("does not continue after a dismissal, or into a flow already seen", () => {
    const store = createStore(["tour"]);
    store.startFlow("welcome");
    store.complete();
    expect(store.active).toBeNull();

    const fresh = createStore();
    fresh.startFlow("tour");
    fresh.skip();
    expect(fresh.active).toBeNull();
    expect(fresh.hasSeen("tour")).toBe(true);
  });

  it("starts one flow at a time, but replays on request", () => {
    const store = createStore(["tour"]);

    store.startFlow("welcome");
    expect(store.startFlow("tour")).toBe(false);

    expect(store.replayFlow("tour")).toBe(true);
    expect(store.activeFlow?.id).toBe("tour");
  });

  it("ignores flows it doesn't know until they're registered", () => {
    const store = createStore([], []);
    expect(store.startFlow("tour")).toBe(false);

    store.registerFlows([tour]);
    expect(store.startFlow("tour")).toBe(true);
  });

  it("lets observers react to tips being marked seen", () => {
    const store = createStore();
    const seen: boolean[] = [];
    const dispose = autorun(() => seen.push(store.hasSeen("tab_tooltip")));

    store.markSeen("tab_tooltip");
    store.markSeen("tab_tooltip");
    dispose();

    expect(seen).toEqual([false, true]);
  });

  it("offers a nudge once per pair after enough switches in one place", () => {
    const store = new OnboardingStore({
      storage: createMemoryOnboardingTipStorage(),
      switchThreshold: 4,
    });

    expect(store.recordSwitch("right", "tm", "qa")).toBe(false);
    expect(store.recordSwitch("right", "qa", "tm")).toBe(false);
    // Another panel's switches count apart.
    expect(store.recordSwitch("bottom", "tm", "qa")).toBe(false);
    expect(store.recordSwitch("right", "tm", "qa")).toBe(false);
    expect(store.recordSwitch("right", "qa", "tm")).toBe(true);

    expect(store.nudge).toEqual({
      tipId: "nudge:qa+tm",
      scope: "right",
      pair: ["qa", "tm"],
      from: "qa",
      to: "tm",
    });

    store.resolveNudge("nudge:qa+tm");
    expect(store.nudge).toBeNull();
    for (let n = 0; n < 8; n += 1) {
      expect(store.recordSwitch("right", "tm", "qa")).toBe(false);
    }
  });

  it("remembers seen tips in localStorage, honouring an older key", () => {
    localStorage.setItem("old-density-key", "true");
    const storage = () =>
      createLocalOnboardingTipStorage({
        prefix: "test-tip:v1:",
        legacyKeys: { density_prompt: { key: "old-density-key", value: "true" } },
      });

    const first = new OnboardingStore({ storage: storage(), flows: [tour] });
    expect(first.hasSeen("density_prompt")).toBe(true);
    first.startFlow("tour");
    first.dismiss();

    expect(localStorage.getItem("test-tip:v1:tour")).toBe("seen");
    expect(new OnboardingStore({ storage: storage() }).hasSeen("tour")).toBe(true);
  });
  it("counts tips seen in another browser as seen, and closes them if on screen", () => {
    const storage = createMemoryOnboardingTipStorage();
    const store = new OnboardingStore({ flows: [welcome, tour], storage });
    expect(store.startFlow("welcome")).toBe(true);
    let renders = 0;
    const dispose = autorun(() => {
      store.hasSeen("tour");
      renders += 1;
    });

    store.syncSeen(["welcome", "tour"]);
    expect(store.active).toBeNull();
    expect(store.hasSeen("tour")).toBe(true);
    expect(renders).toBe(2);
    // Remembered here too, so the next visit knows before the account loads.
    expect(storage.hasSeen("tour")).toBe(true);
    // Nothing new: nothing changes.
    store.syncSeen(["tour"]);
    expect(renders).toBe(2);
    dispose();
  });

  it("lists tips seen in this browser before and during the visit", () => {
    const storage = createLocalOnboardingTipStorage({
      prefix: "tip:",
      legacyKeys: { density: { key: "old-density", value: "true" } },
    });
    localStorage.setItem("tip:tour", "seen");
    localStorage.setItem("old-density", "true");
    localStorage.setItem("other:welcome", "seen");
    const store = new OnboardingStore({ storage });
    store.markSeen("nudge:a+b");

    expect(store.listSeenTips().sort()).toEqual(["density", "nudge:a+b", "tour"]);
    expect([...store.sessionSeenTips]).toEqual(["nudge:a+b"]);
  });
});
