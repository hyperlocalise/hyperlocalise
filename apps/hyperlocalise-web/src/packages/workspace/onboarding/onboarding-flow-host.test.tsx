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

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import {
  defineOnboardingFlow,
  onboardingAnchorProps,
  onboardingAnchorSelector,
  type OnboardingStepContentProps,
} from "./onboarding-flow";
import { OnboardingFlowHost, ONBOARDING_HIGHLIGHT_ATTRIBUTE } from "./onboarding-flow-host";
import { OnboardingStore } from "./onboarding-store";
import { createMemoryOnboardingTipStorage } from "./onboarding-tip-storage";

const message = (defaultMessage: string) => ({ id: defaultMessage, defaultMessage });

function Choices({ controls }: OnboardingStepContentProps) {
  return (
    <button type="button" onClick={controls.complete}>
      Pick me
    </button>
  );
}

const welcome = defineOnboardingFlow({
  id: "welcome",
  continueWith: "tour",
  steps: [
    {
      id: "choose",
      kind: "card",
      footer: "skip-only",
      title: message("Welcome"),
      description: message("Pick one"),
      content: Choices,
    },
  ],
});

const tour = defineOnboardingFlow({
  id: "tour",
  steps: [
    {
      id: "button",
      kind: "coach-mark",
      target: onboardingAnchorSelector("the-button"),
      title: message("This is the button"),
      skipLabel: message("Skip tour"),
    },
    {
      id: "missing",
      kind: "coach-mark",
      target: ["#not-on-the-page", "#nor-this"],
      title: message("Somewhere else"),
    },
  ],
});

function renderHost(store: OnboardingStore) {
  return render(
    <IntlProvider locale="en" defaultLocale="en" onError={() => undefined}>
      <button type="button" {...onboardingAnchorProps("the-button")}>
        Target
      </button>
      <OnboardingFlowHost store={store} />
    </IntlProvider>,
  );
}

function createStore() {
  return new OnboardingStore({
    flows: [welcome, tour],
    storage: createMemoryOnboardingTipStorage(),
  });
}

describe("OnboardingFlowHost", () => {
  it("shows nothing without an active flow", () => {
    renderHost(createStore());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("draws a card's own content, which can finish the flow", async () => {
    const user = userEvent.setup();
    const store = createStore();
    renderHost(store);

    act(() => {
      store.startFlow("welcome");
    });
    const card = await screen.findByRole("dialog", { name: "Welcome" });
    expect(card).toHaveTextContent("Pick one");
    // One click chooses, so the card offers only Skip.
    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Pick me" }));

    expect(store.hasSeen("welcome")).toBe(true);
    expect(store.activeFlow?.id).toBe("tour");
  });

  it("points a coach mark at its target and highlights it", async () => {
    const user = userEvent.setup();
    const store = createStore();
    renderHost(store);

    act(() => {
      store.startFlow("tour");
    });

    expect(await screen.findByText("This is the button")).toBeInTheDocument();
    expect(screen.getByText("1 of 2")).toBeInTheDocument();
    // Focus moves in, so a screen reader announces the tip.
    await waitFor(() => expect(screen.getByRole("button", { name: "Skip tour" })).toHaveFocus());
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Target" })).toHaveAttribute(
        ONBOARDING_HIGHLIGHT_ATTRIBUTE,
      ),
    );

    await user.click(screen.getByRole("button", { name: "Next" }));

    // No target on the page: the tip shows as a card instead.
    expect(await screen.findByRole("dialog", { name: "Somewhere else" })).toBeInTheDocument();
    // The card is modal, so the target is hidden from the accessibility tree behind it.
    expect(screen.getByRole("button", { name: "Target", hidden: true })).not.toHaveAttribute(
      ONBOARDING_HIGHLIGHT_ATTRIBUTE,
    );

    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(store.active).toBeNull();
    expect(store.hasSeen("tour")).toBe(true);
  });

  it("skips a tour with Escape, but keeps it open when people press elsewhere", async () => {
    const user = userEvent.setup();
    const store = createStore();
    renderHost(store);

    act(() => {
      store.startFlow("tour");
    });
    await screen.findByText("This is the button");
    await user.click(screen.getByRole("button", { name: "Target" }));
    expect(screen.getByText("This is the button")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(store.active).toBeNull();
  });

  it("ends a tour from its Skip button", async () => {
    const user = userEvent.setup();
    const store = createStore();
    renderHost(store);

    act(() => {
      store.startFlow("tour");
    });
    await user.click(await screen.findByRole("button", { name: "Skip tour" }));

    expect(store.active).toBeNull();
    expect(store.hasSeen("tour")).toBe(true);
  });
});
