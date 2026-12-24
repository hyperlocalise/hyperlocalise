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
import { expect, fireEvent, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "./button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "./hover-card";
import { Rows } from "./layout/rows";
import { Text } from "./typography";

const meta = {
  title: "UI/Hover Card",
  component: HoverCard,
  subcomponents: { HoverCardContent },
  tags: ["autodocs"],
  args: { openDelay: 300, closeDelay: 200, disabled: false },
  argTypes: {
    open: { control: false },
    defaultOpen: { control: false },
    container: { control: false },
    children: { control: false },
  },
} satisfies Meta<typeof HoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** More about a person, team or file, for people who point at its name. */
export const Default: Story = {
  render: (args) => (
    <HoverCard {...args}>
      <HoverCardTrigger render={<Button variant="link" />}>@localization-team</HoverCardTrigger>
      <HoverCardContent>
        <Rows spacing="0.5u">
          <Text size="small" weight="medium">
            Localization team
          </Text>
          <Text size="small" tone="subtle">
            Owns glossary updates, reviewer assignment, and provider sync settings.
          </Text>
        </Rows>
      </HoverCardContent>
    </HoverCard>
  ),
  play: async ({ canvas }) => {
    await userEvent.hover(canvas.getByRole("button", { name: "@localization-team" }));
    const text = await screen.findByText("Localization team");
    await waitFor(() => expect(text).toBeVisible());
  },
};

/** `width="auto"` with a smaller `padding` is for a line or two. */
export const Small: Story = {
  render: (args) => (
    <HoverCard {...args} openDelay={0}>
      <HoverCardTrigger render={<Button variant="link" />}>Priority</HoverCardTrigger>
      <HoverCardContent width="auto" padding="1.5u">
        Change priority
      </HoverCardContent>
    </HoverCard>
  ),
  play: async ({ canvas }) => {
    await userEvent.hover(canvas.getByRole("button", { name: "Priority" }));
    const text = await screen.findByText("Change priority");
    await waitFor(() => expect(text).toBeVisible());
  },
};

export const OpensOnHoverAndFocus: Story = {
  tags: ["!autodocs"],
  render: () => (
    <HoverCard openDelay={0} closeDelay={0}>
      <HoverCardTrigger href="#team">@localization-team</HoverCardTrigger>
      <HoverCardContent>Owns glossary updates.</HoverCardContent>
    </HoverCard>
  ),
  play: async ({ canvas }) => {
    const link = canvas.getByRole("link", { name: "@localization-team" });
    await userEvent.hover(link);
    const card = await screen.findByText("Owns glossary updates.");
    await waitFor(() => expect(card).toBeVisible());
    await userEvent.unhover(link);
    // Out of the area between the link and the card, which keeps the card open.
    await fireEvent.pointerMove(document.body, {
      clientX: window.innerWidth - 1,
      clientY: window.innerHeight - 1,
    });
    await waitFor(() => expect(card).not.toBeInTheDocument());

    await userEvent.tab();
    await expect(link).toHaveFocus();
    await waitFor(() => expect(screen.getByText("Owns glossary updates.")).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByText("Owns glossary updates.")).not.toBeInTheDocument(),
    );
    await expect(link).toHaveFocus();
  },
};
