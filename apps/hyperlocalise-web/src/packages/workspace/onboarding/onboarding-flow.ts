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
import type { ComponentType } from "react";
import type { MessageDescriptor } from "react-intl";

/*
 * Onboarding flows are plain config: a list of steps, each a centred card or a coach
 * mark pointing at an element on the page. `OnboardingStore` runs them and remembers
 * which have been seen; `OnboardingFlowHost` draws the active step. A surface adds a flow
 * by writing one of these objects, not new state or components.
 */

/** What the person can do from a step, handed to a card's custom content. */
export type OnboardingStepControls = {
  /** Goes to the next step, or completes the flow on the last one. */
  next: () => void;
  back: () => void;
  /** Ends the flow as finished, which starts its `continueWith` flow. */
  complete: () => void;
  /** Ends the flow without finishing it. */
  dismiss: () => void;
};

export type OnboardingStepContentProps = {
  controls: OnboardingStepControls;
};

type OnboardingStepBase = {
  /** Unique within its flow. */
  id: string;
  title: MessageDescriptor;
  description?: MessageDescriptor;
  /** Label of the skip button; it reads "Skip" when left out. */
  skipLabel?: MessageDescriptor;
};

/** A centred card, for choices and welcomes that don't point at anything. */
export type OnboardingCardStep = OnboardingStepBase & {
  kind: "card";
  /** Custom body under the title, such as a picker; it can end the flow itself. */
  content?: ComponentType<OnboardingStepContentProps>;
  /** `wide` fits a grid of choices. */
  size?: "default" | "wide";
  /**
   * `navigation` shows Back and Next; `skip-only` leaves moving on to the content, as
   * a picker does when one click chooses.
   */
  footer?: "navigation" | "skip-only";
};

/** A popover pointing at an element, for tours. */
export type OnboardingCoachMarkStep = OnboardingStepBase & {
  kind: "coach-mark";
  /**
   * CSS selectors for the element to point at, tried in order; the first one on the
   * page wins. With none on the page, the step shows as a centred card instead.
   */
  target: string | readonly string[];
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  /**
   * `inside` points at the top of the target from within it, for targets that fill the
   * screen (a work area) where nothing fits beside them.
   */
  position?: "outside" | "inside";
};

export type OnboardingStep = OnboardingCardStep | OnboardingCoachMarkStep;

export type OnboardingFlow = {
  /** Also the tip id marked seen when the flow ends, so it shows once. */
  id: string;
  steps: readonly OnboardingStep[];
  /** What Skip does: `dismiss` ends the flow; `complete` ends it as finished. */
  skipBehavior?: "dismiss" | "complete";
  /** A flow to start when this one completes, unless it has been seen. */
  continueWith?: string;
};

/** Identity helper, so flow objects are checked where they're written. */
export function defineOnboardingFlow(flow: OnboardingFlow): OnboardingFlow {
  return flow;
}

/** The attribute a coach mark can target: `[data-onboarding-anchor="…"]`. */
export const ONBOARDING_ANCHOR_ATTRIBUTE = "data-onboarding-anchor";

/** Spread on an element to make it a coach mark target. */
export function onboardingAnchorProps(anchor: string) {
  return { [ONBOARDING_ANCHOR_ATTRIBUTE]: anchor };
}

/** The selector that finds an element marked with {@link onboardingAnchorProps}. */
export function onboardingAnchorSelector(anchor: string) {
  return `[${ONBOARDING_ANCHOR_ATTRIBUTE}="${anchor}"]`;
}

/** The first element on the page matching one of a step's selectors. */
export function resolveOnboardingTarget(
  target: OnboardingCoachMarkStep["target"],
  root: ParentNode = document,
): Element | null {
  const selectors = typeof target === "string" ? [target] : target;
  for (const selector of selectors) {
    const element = root.querySelector(selector);
    if (element) {
      return element;
    }
  }
  return null;
}
