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
import { Column } from "@/components/ui/layout/column";
import { observer } from "mobx-react-lite";
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Row } from "@/components/ui/layout/row";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from "@/components/ui/popover";

import {
  resolveOnboardingTarget,
  type OnboardingCardStep,
  type OnboardingCoachMarkStep,
  type OnboardingStep,
  type OnboardingStepControls,
} from "./onboarding-flow";
import type { OnboardingStore } from "./onboarding-store";
import { onboardingMessages as messages } from "./onboarding.messages";

/** Set on a coach mark's target while it's pointed at, for the highlight in `globals.css`. */
export const ONBOARDING_HIGHLIGHT_ATTRIBUTE = "data-onboarding-highlight";

/** Frames to wait for a coach mark's target to mount before showing the step as a card. */
const TARGET_WAIT_FRAMES = 30;
/** How far below a target's top edge an `inside` coach mark points. */
const INSIDE_ANCHOR_OFFSET_PX = 24;

/** A point at the top centre of `element`, inside it, that follows it as it moves. */
function insideAnchor(element: Element) {
  return {
    getBoundingClientRect: () => {
      const rect = element.getBoundingClientRect();
      return new DOMRect(rect.left + rect.width / 2, rect.top + INSIDE_ANCHOR_OFFSET_PX, 0, 0);
    },
  };
}

type StepFrameProps = {
  step: OnboardingStep;
  controls: OnboardingStepControls;
  stepIndex: number;
  stepCount: number;
  onSkip: () => void;
};

/**
 * Draws the step of `store`'s active flow: a centred card, or a coach mark beside its
 * target. Mount one per surface, where its flows' targets are on screen.
 */
export const OnboardingFlowHost = observer(function OnboardingFlowHost({
  store,
}: {
  store: OnboardingStore;
}) {
  const step = store.activeStep;
  const flowId = store.active?.flowId;
  const controls = useMemo<OnboardingStepControls>(
    () => ({
      next: () => store.next(),
      back: () => store.back(),
      complete: () => store.complete(),
      dismiss: () => store.dismiss(),
    }),
    [store],
  );
  if (!step || !flowId) {
    return null;
  }
  const props: StepFrameProps = {
    step,
    controls,
    stepIndex: store.stepIndex,
    stepCount: store.stepCount,
    onSkip: () => store.skip(),
  };
  // A new key per step, so each one opens (and positions) fresh.
  const key = `${flowId}:${step.id}`;
  return step.kind === "card" ? (
    <OnboardingCard key={key} {...props} />
  ) : (
    <OnboardingCoachMark key={key} {...props} step={step} />
  );
});

function OnboardingProgress({ stepIndex, stepCount }: { stepIndex: number; stepCount: number }) {
  if (stepCount <= 1) {
    return null;
  }
  return (
    <Column
      tagName="span"
      width="fluid"
      alignY="center"
      textSize="xsmall"
      textTone="subtle"
      textNumeric="tabular"
    >
      <FormattedMessage
        {...messages.progress}
        values={{ current: stepIndex + 1, total: stepCount }}
      />
    </Column>
  );
}

/** Skip, Back and Next (Done on the last step), as a step's footer asks. */
function OnboardingStepActions({ step, controls, stepIndex, stepCount, onSkip }: StepFrameProps) {
  const intl = useIntl();
  const isLast = stepIndex >= stepCount - 1;
  const navigation = step.kind === "coach-mark" || (step.footer ?? "navigation") === "navigation";
  return (
    <>
      <OnboardingProgress stepIndex={stepIndex} stepCount={stepCount} />
      {navigation && isLast ? null : (
        <Button type="button" variant="ghost" size="sm" onClick={onSkip}>
          {intl.formatMessage(step.skipLabel ?? messages.skip)}
        </Button>
      )}
      {navigation && stepIndex > 0 ? (
        <Button type="button" variant="outline" size="sm" onClick={controls.back}>
          <FormattedMessage {...messages.back} />
        </Button>
      ) : null}
      {navigation ? (
        <Button type="button" size="sm" onClick={controls.next}>
          <FormattedMessage {...(isLast ? messages.done : messages.next)} />
        </Button>
      ) : null}
    </>
  );
}

function OnboardingCard(props: StepFrameProps) {
  const { step, controls, onSkip } = props;
  const Content = step.kind === "card" ? step.content : undefined;
  const size: OnboardingCardStep["size"] = step.kind === "card" ? step.size : "default";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // Escape and clicking outside count as Skip.
        if (!open) onSkip();
      }}
    >
      {/* One step of a tour: Back, Skip and Next, and nothing to fill in. */}
      {/* oxlint-disable-next-line hyperlocalise/dialog-shape */}
      <DialogContent
        showCloseButton={false}
        data-onboarding-step={step.id}
        size={size === "wide" ? "3xl" : "md"}
      >
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...step.title} />
          </DialogTitle>
          {step.description ? (
            <DialogDescription>
              <FormattedMessage {...step.description} />
            </DialogDescription>
          ) : null}
        </DialogHeader>
        {Content ? <Content controls={controls} /> : null}
        <DialogFooter>
          <OnboardingStepActions {...props} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Finds a coach mark's target, waiting a few frames for it to mount. */
function useOnboardingTarget(target: OnboardingCoachMarkStep["target"]) {
  const [found, setFound] = useState<{ element: Element | null } | null>(null);
  const targetKey = typeof target === "string" ? target : target.join("\n");
  useLayoutEffect(() => {
    let frame = 0;
    let tries = 0;
    const find = () => {
      const element = resolveOnboardingTarget(targetKey.split("\n"));
      if (element || tries >= TARGET_WAIT_FRAMES) {
        setFound({ element });
        return;
      }
      tries += 1;
      frame = requestAnimationFrame(find);
    };
    find();
    return () => cancelAnimationFrame(frame);
  }, [targetKey]);
  return found;
}

function useHighlight(element: Element | null) {
  useEffect(() => {
    if (!element) {
      return;
    }
    element.setAttribute(ONBOARDING_HIGHLIGHT_ATTRIBUTE, "");
    return () => element.removeAttribute(ONBOARDING_HIGHLIGHT_ATTRIBUTE);
  }, [element]);
}

function OnboardingCoachMark(props: StepFrameProps & { step: OnboardingCoachMarkStep }) {
  const { step, onSkip } = props;
  const found = useOnboardingTarget(step.target);
  const element = found?.element ?? null;
  useHighlight(element);
  const anchor = useMemo(
    () => (element && step.position === "inside" ? insideAnchor(element) : element),
    [element, step.position],
  );
  // Opens once it has mounted: a popover that starts open doesn't take focus, so a screen reader
  // wouldn't announce it.
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(anchor !== null), [anchor]);
  if (!found) {
    return null;
  }
  // A target that never appeared (a collapsed panel, a narrow screen): show the tip anyway.
  if (!element) {
    return <OnboardingCard {...props} />;
  }
  return (
    <Popover
      open={open}
      onOpenChange={(open, details) => {
        // Escape skips; clicks elsewhere leave the tour open, so people can try things.
        if (!open && details.reason === "escape-key") onSkip();
      }}
    >
      <PopoverContent
        anchor={anchor}
        side={step.side ?? "bottom"}
        align={step.align ?? "center"}
        sideOffset={8}
        data-onboarding-step={step.id}
        width="lg"
      >
        <CoachMarkBody {...props} />
      </PopoverContent>
    </Popover>
  );
}

function CoachMarkBody(props: StepFrameProps): ReactNode {
  const { step } = props;
  return (
    <>
      <PopoverHeader>
        <PopoverTitle>
          <FormattedMessage {...step.title} />
        </PopoverTitle>
        {step.description ? (
          <PopoverDescription>
            <FormattedMessage {...step.description} />
          </PopoverDescription>
        ) : null}
      </PopoverHeader>
      <Row spacing="1u" alignX="end" alignY="center" width="auto">
        <OnboardingStepActions {...props} />
      </Row>
    </>
  );
}
