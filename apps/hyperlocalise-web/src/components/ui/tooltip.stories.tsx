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
import type { ComponentProps } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "./button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Kbd } from "./kbd";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { Text } from "./typography";

const SIDES = ["top", "right", "bottom", "left"] as const;

type TooltipArgs = ComponentProps<typeof Tooltip> &
  Pick<ComponentProps<typeof TooltipContent>, "side">;

const meta = {
  title: "UI/Tooltip",
  component: Tooltip,
  subcomponents: { TooltipContent },
  tags: ["autodocs"],
  args: { side: "bottom", disabled: false, whenTruncated: false },
  argTypes: {
    side: { table: { category: "TooltipContent" }, control: "inline-radio", options: SIDES },
    open: { control: false },
    defaultOpen: { control: false },
    container: { control: false },
    children: { control: false },
  },
} satisfies Meta<TooltipArgs>;

export default meta;
type Story = StoryObj<TooltipArgs>;

/** One short sentence that adds to the label of the control. */
export const Default: Story = {
  render: ({ side, ...tooltip }) => (
    <Tooltip {...tooltip}>
      <TooltipTrigger render={<Button variant="outline" />}>Sync now</TooltipTrigger>
      <TooltipContent side={side}>Syncs source strings from the connected provider.</TooltipContent>
    </Tooltip>
  ),
  play: async ({ canvas }) => {
    await userEvent.hover(canvas.getByRole("button", { name: "Sync now" }));
    await waitFor(() => expect(screen.getByRole("tooltip")).toBeVisible());
  },
};

/** Put a title above the text with `Rows`. Longer text wraps by itself. */
export const TitleAndText: Story = {
  render: ({ side, ...tooltip }) => (
    <Tooltip {...tooltip}>
      <TooltipTrigger render={<Button variant="outline" />}>Draft</TooltipTrigger>
      <TooltipContent side={side}>
        <Rows spacing="0">
          <Text size="inherit" weight="semibold">
            Draft
          </Text>
          <Text size="inherit">
            Only people who can edit this dictionary see it. Publish it to use it in checks.
          </Text>
        </Rows>
      </TooltipContent>
    </Tooltip>
  ),
  play: async ({ canvas }) => {
    await userEvent.hover(canvas.getByRole("button", { name: "Draft" }));
    const tooltip = await screen.findByRole("tooltip");
    await waitFor(() => expect(tooltip).toBeVisible());
    const [title, text] = tooltip.querySelectorAll("p");
    await expect(text!.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      title!.getBoundingClientRect().bottom,
    );
  },
};

/** It moves to the other side by itself where there is no room. A shortcut goes after the text. */
export const Sides: Story = {
  render: () => (
    <Row spacing="1u">
      {SIDES.map((side) => (
        <Tooltip key={side}>
          <TooltipTrigger render={<Button variant="outline" />}>{side}</TooltipTrigger>
          <TooltipContent side={side}>
            Save <Kbd>⌘S</Kbd>
          </TooltipContent>
        </Tooltip>
      ))}
    </Row>
  ),
  play: async ({ canvas }) => {
    await userEvent.hover(canvas.getByRole("button", { name: "bottom" }));
    await waitFor(() => expect(screen.getByRole("tooltip")).toBeVisible());
  },
};

/** The first tooltip waits. Its neighbour opens at once and skips the animation. */
export const Toolbar: Story = {
  render: () => (
    <Row spacing="0.5u">
      {["Bold", "Italic", "Underline"].map((label) => (
        <Tooltip key={label}>
          <TooltipTrigger render={<Button variant="ghost" />}>{label}</TooltipTrigger>
          <TooltipContent>{`Make it ${label.toLowerCase()}`}</TooltipContent>
        </Tooltip>
      ))}
    </Row>
  ),
  play: async ({ canvas }) => {
    const bold = canvas.getByRole("button", { name: "Bold" });
    const italic = canvas.getByRole("button", { name: "Italic" });

    await userEvent.hover(bold);
    await expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    await expect(await screen.findByText("Make it bold")).not.toHaveAttribute("data-instant");
    await expect(bold).toHaveAccessibleDescription("Make it bold");

    await userEvent.hover(italic);
    await expect(screen.getByText("Make it italic")).toHaveAttribute("data-instant");
    await waitFor(() => expect(screen.queryByText("Make it bold")).not.toBeInTheDocument());

    await userEvent.unhover(italic);
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
  },
};

export const Keyboard: Story = {
  tags: ["!autodocs"],
  render: () => (
    <Tooltip>
      <TooltipTrigger render={<Button variant="outline" />}>Share</TooltipTrigger>
      <TooltipContent>Anyone with the link can view</TooltipContent>
    </Tooltip>
  ),
  play: async ({ canvas }) => {
    await userEvent.tab();
    await waitFor(() => expect(screen.getByRole("tooltip")).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
    await expect(canvas.getByRole("button", { name: "Share" })).toHaveFocus();
  },
};

/** Text styles around the trigger stay out of the tooltip. */
export const InTruncatedText: Story = {
  tags: ["!autodocs"],
  render: () => (
    <p className="w-40 truncate p-12 font-mono text-lg uppercase">
      <Tooltip open>
        <TooltipTrigger render={<span />}>checkout.summary.total</TooltipTrigger>
        <TooltipContent side="bottom">
          The key of this string. It names the string in your files, so it stays the same when the
          source text changes.
        </TooltipContent>
      </Tooltip>
    </p>
  ),
  play: async () => {
    const style = getComputedStyle(await screen.findByRole("tooltip"));
    await expect(style.whiteSpace).toBe("normal");
    await expect(style.textTransform).toBe("none");
  },
};

/** `whenTruncated` repeats a text only where it is cut off. */
export const WhenTruncated: Story = {
  render: () => (
    <div className="grid w-40 gap-2">
      {["checkout.summary.total_with_discount", "cart.title"].map((key) => (
        <Tooltip key={key} whenTruncated>
          <TooltipTrigger render={<span className="truncate" />}>{key}</TooltipTrigger>
          <TooltipContent side="bottom">{key}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  ),
  play: async ({ canvas }) => {
    const cut = canvas.getByText("checkout.summary.total_with_discount");
    const whole = canvas.getByText("cart.title");

    await userEvent.hover(whole);
    await new Promise((resolve) => setTimeout(resolve, 700));
    await expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    await userEvent.hover(cut);
    await waitFor(() => expect(screen.getByRole("tooltip")).toBeVisible());
  },
};

/** One button opens a menu and has a tooltip. */
export const OnMenuTrigger: Story = {
  render: () => (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={<DropdownMenuTrigger render={<Button variant="outline">More</Button>} />}
        />
        <TooltipContent>More actions</TooltipContent>
      </Tooltip>
      <DropdownMenuContent>
        <DropdownMenuItem>Rename</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole("button", { name: "More" });
    await userEvent.hover(trigger);
    await waitFor(() => expect(screen.getByRole("tooltip")).toBeVisible());
    await userEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Rename" })).toBeVisible());
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
  },
};

/** A press on the tooltip counts as a press inside the dialog. */
export const InDialog: Story = {
  tags: ["!autodocs"],
  render: () => (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>Open</DialogTrigger>
      <DialogContent>
        <DialogTitle>Invite people</DialogTitle>
        <Tooltip>
          <TooltipTrigger render={<Button variant="outline" />}>Role</TooltipTrigger>
          <TooltipContent>Reviewers can approve translations</TooltipContent>
        </Tooltip>
      </DialogContent>
    </Dialog>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Open" }));
    await userEvent.hover(await screen.findByRole("button", { name: "Role" }));
    const tooltip = await screen.findByText("Reviewers can approve translations");
    await userEvent.click(tooltip);
    await expect(screen.getByRole("dialog", { name: "Invite people" })).toHaveAttribute(
      "data-open",
    );
  },
};
