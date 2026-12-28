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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState, type ComponentProps } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";

import {
  defineOnboardingFlow,
  onboardingAnchorProps,
  onboardingAnchorSelector,
  type OnboardingFlow,
  type OnboardingStepContentProps,
} from "./onboarding-flow";
import { OnboardingFlowHost } from "./onboarding-flow-host";
import { OnboardingStore } from "./onboarding-store";
import { createMemoryOnboardingTipStorage } from "./onboarding-tip-storage";

const text = (defaultMessage: string) => ({ id: defaultMessage, defaultMessage });

function LayoutChoices({ controls }: OnboardingStepContentProps) {
  return (
    <Row spacing="1u">
      {["Side by side", "Stacked", "Focus"].map((name) => (
        <Button key={name} type="button" variant="outline" onClick={controls.complete}>
          {name}
        </Button>
      ))}
    </Row>
  );
}

const welcome = defineOnboardingFlow({
  id: "welcome",
  steps: [
    {
      id: "welcome",
      kind: "card",
      title: text("Welcome to the editor"),
      description: text("Take a minute to see where things are."),
    },
  ],
});

const pickLayout = defineOnboardingFlow({
  id: "pick-layout",
  steps: [
    {
      id: "pick-layout",
      kind: "card",
      size: "wide",
      footer: "skip-only",
      title: text("Choose a layout"),
      description: text("You can change it later."),
      content: LayoutChoices,
    },
  ],
});

const tour = defineOnboardingFlow({
  id: "tour",
  steps: [
    {
      id: "layout",
      kind: "coach-mark",
      target: onboardingAnchorSelector("layout"),
      title: text("Change the layout here"),
      description: text("Panels stay where you put them."),
    },
    {
      id: "work-area",
      kind: "coach-mark",
      target: onboardingAnchorSelector("work-area"),
      position: "inside",
      title: text("Translate here"),
      description: text("Press Enter to go to the next text."),
    },
  ],
});

const missingTarget = defineOnboardingFlow({
  id: "missing-target",
  steps: [
    {
      id: "missing",
      kind: "coach-mark",
      target: onboardingAnchorSelector("not-on-the-page"),
      title: text("Review comments here"),
    },
  ],
});

const longText = defineOnboardingFlow({
  id: "long-text",
  steps: [
    {
      id: "long-text",
      kind: "coach-mark",
      target: onboardingAnchorSelector("layout"),
      title: text(
        "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft",
      ),
      description: text(`${"Everything about this panel, in more words than fit. ".repeat(6)}`),
    },
  ],
});

/** A small screen with the two places that the tour points at. The button starts the flow. */
function Screen({ flow }: { flow: OnboardingFlow }) {
  const [store] = useState(
    () => new OnboardingStore({ flows: [flow], storage: createMemoryOnboardingTipStorage() }),
  );

  return (
    <Box padding="3u">
      <Button
        type="button"
        variant="outline"
        {...onboardingAnchorProps("layout")}
        onClick={() => store.replayFlow(flow.id)}
      >
        Layout
      </Button>
      <Box paddingTop="3u">
        <Box
          {...onboardingAnchorProps("work-area")}
          border="standard"
          borderRadius="standard"
          minHeight="section"
          padding="2u"
        >
          Work area
        </Box>
      </Box>
      <OnboardingFlowHost store={store} />
    </Box>
  );
}

type HostArgs = ComponentProps<typeof OnboardingFlowHost> & { flow: OnboardingFlow };

const meta = {
  title: "Packages/Workspace/Onboarding/Onboarding Flow Host",
  component: OnboardingFlowHost,
  tags: ["autodocs"],
  argTypes: { store: { control: false }, flow: { table: { disable: true } } },
  render: ({ flow }) => <Screen flow={flow} />,
} satisfies Meta<HostArgs>;

export default meta;
type Story = StoryObj<HostArgs>;

async function start(canvas: { getByRole: typeof screen.getByRole }) {
  await userEvent.click(canvas.getByRole("button", { name: "Layout" }));
}

/** One card in the middle. Press Layout to see it. */
export const Default: Story = {
  args: { flow: welcome },
  play: async ({ canvas }) => {
    await start(canvas);
    const card = await screen.findByRole("dialog", { name: "Welcome to the editor" });
    await waitFor(() => expect(card).toBeVisible());
  },
};

/** The choice moves on by itself, so the card only offers Skip. */
export const CardWithChoices: Story = {
  args: { flow: pickLayout },
  play: async ({ canvas }) => {
    await start(canvas);
    const card = await screen.findByRole("dialog", { name: "Choose a layout" });
    await waitFor(() => expect(card).toBeVisible());
    await expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();
    await expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
  },
};

/** The first tip points at a button, the second into a large area. */
export const Tour: Story = {
  args: { flow: tour },
  play: async ({ canvas }) => {
    await start(canvas);
    const first = await screen.findByRole("dialog", { name: "Change the layout here" });
    await waitFor(() => expect(first).toBeVisible());
    await expect(screen.getByText("1 of 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));

    const second = await screen.findByRole("dialog", { name: "Translate here" });
    await waitFor(() => expect(second).toBeVisible());
    await expect(screen.getByRole("button", { name: "Back" })).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
  },
};

/** A tip whose target isn't on screen shows as a card. */
export const MissingTarget: Story = {
  tags: ["!autodocs"],
  args: { flow: missingTarget },
  play: async ({ canvas }) => {
    await start(canvas);
    const card = await screen.findByRole("dialog", { name: "Review comments here" });
    await waitFor(() => expect(card).toBeVisible());
  },
};

export const LongText: Story = {
  tags: ["!autodocs"],
  args: { flow: longText },
  play: async ({ canvas }) => {
    await start(canvas);
    const tip = await screen.findByRole("dialog");
    await waitFor(() => expect(tip).toBeVisible());
    await expect(tip.scrollWidth).toBeLessThanOrEqual(tip.clientWidth);
  },
};
