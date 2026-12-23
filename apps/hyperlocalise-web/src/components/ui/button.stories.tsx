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
import {
  ArrowRightIcon,
  CaretDownIcon,
  FunnelSimpleIcon,
  GitPullRequestIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/ssr";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { Button, ButtonChevron, ButtonCount, ButtonIndicator } from "./button";
import { ButtonGroup, ButtonGroupSeparator } from "./button-group";

const buttonVariants = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
  "pill",
  "quiet",
] as const;
const buttonSizes = [
  "xs",
  "compact",
  "sm",
  "default",
  "lg",
  "icon-xs",
  "icon-compact",
  "icon-sm",
  "icon",
  "icon-lg",
] as const;

const meta = {
  title: "UI/Button",
  component: Button,
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex max-w-5xl flex-col gap-8 p-6">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Variants</h2>
        <div className="flex flex-wrap items-center gap-3">
          {buttonVariants.map((variant) => (
            <Button key={variant} variant={variant}>
              {variant}
            </Button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Sizes</h2>
        <div className="flex flex-wrap items-center gap-3">
          {buttonSizes.map((size) => (
            <Button
              key={size}
              aria-label={size.startsWith("icon") ? `${size} button` : undefined}
              size={size}
            >
              {size.startsWith("icon") ? <ArrowRightIcon /> : size}
            </Button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">States</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button>
            <PlusIcon data-icon="inline-start" />
            Leading icon
          </Button>
          <Button variant="outline">
            Trailing icon
            <GitPullRequestIcon data-icon="inline-end" />
          </Button>
          <Button disabled>Disabled</Button>
          <Button render={<a href="#projects" />} variant="outline">
            Link
          </Button>
          <Button disabled render={<a href="#projects" />} variant="outline">
            Disabled link
          </Button>
          <Button aria-label="Open project" size="icon" variant="ghost">
            <ArrowRightIcon />
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Dense (editor)</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="compact" variant="outline">
            Apply
          </Button>
          <Button size="compact" variant="quiet">
            <PlusIcon data-icon="inline-start" />
            Add note
          </Button>
          <Button aria-label="Collapse panel" size="icon-compact" variant="quiet">
            <CaretDownIcon />
          </Button>
          <Button aria-label="Search (pressed)" aria-pressed size="icon-compact" variant="quiet">
            <MagnifyingGlassIcon />
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Push failed. <Button variant="link">Retry</Button> or{" "}
          <Button size="xs" variant="link">
            view details
          </Button>
          .
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Toggle pills</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button aria-pressed size="sm" variant="pill">
            Open
          </Button>
          <Button aria-pressed={false} size="sm" variant="pill">
            Ignored
          </Button>
          <Button aria-pressed size="sm" variant="pill">
            Fixed
            <ButtonCount>12</ButtonCount>
          </Button>
          <Button aria-pressed={false} disabled size="sm" variant="pill">
            All
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Icon buttons</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button aria-label="Search" size="icon-sm" variant="ghost">
            <MagnifyingGlassIcon />
          </Button>
          <Button aria-label="Search" size="icon-sm" variant="outline">
            <MagnifyingGlassIcon />
          </Button>
          <Button aria-label="Filter" size="icon-sm" variant="pill">
            <FunnelSimpleIcon />
          </Button>
          <Button aria-label="Filter (applied)" data-active size="icon-sm" variant="pill">
            <FunnelSimpleIcon />
          </Button>
          <Button aria-label="Display options" size="icon-sm" variant="pill">
            <SlidersHorizontalIcon />
            <ButtonIndicator />
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Menu and split</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button aria-haspopup="menu" variant="outline">
            Import
            <ButtonChevron />
          </Button>
          <Button aria-haspopup="menu" variant="outline">
            <span className="text-muted-foreground">Sort</span>
            Priority
            <ButtonChevron />
          </Button>
          <Button aria-expanded aria-haspopup="menu" variant="outline">
            Import
            <ButtonChevron />
          </Button>
          <ButtonGroup>
            <Button>
              <PlusIcon data-icon="inline-start" />
              Issue
            </Button>
            <ButtonGroupSeparator className="bg-primary-foreground/25" />
            <Button aria-haspopup="menu" aria-label="More create options" size="icon">
              <CaretDownIcon />
            </Button>
          </ButtonGroup>
        </div>
      </section>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "default" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Open" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};

export const WidthShapeAndTone: Story = {
  render: () => (
    <div className="flex max-w-sm flex-col gap-3 p-6">
      <Button width="full">Full width</Button>
      <Button width="full-on-mobile">Full width on phones</Button>
      <Button width="content" variant="outline" shape="pill">
        Pill
      </Button>
      <Button width="full" variant="outline" align="between">
        Choose a project
        <ButtonChevron />
      </Button>
      <Button width="full" variant="ghost" align="start">
        <PlusIcon data-icon="inline-start" />
        Add language
      </Button>
      <Button width="content" variant="link" tone="muted" underline="always">
        Learn more
      </Button>
      <Button width="content" variant="ghost" tone="critical">
        Remove
      </Button>
    </div>
  ),
  play: async ({ canvas }) => {
    const full = canvas.getByRole("button", { name: "Full width" });
    const pill = canvas.getByRole("button", { name: "Pill" });
    await expect(full.offsetWidth).toBeGreaterThan(pill.offsetWidth * 2);
    await expect(canvas.getByRole("button", { name: "Learn more" })).toHaveStyle({
      textDecorationLine: "underline",
    });
  },
};

export const Pending: Story = {
  render: () => (
    <div className="grid w-fit grid-cols-2 items-center justify-items-start gap-3 p-6">
      <Button>
        <PlusIcon data-icon="inline-start" />
        Create project
      </Button>
      <Button pending>
        <PlusIcon data-icon="inline-start" />
        Create project
      </Button>
      <Button variant="outline" size="sm">
        Save
      </Button>
      <Button variant="outline" size="sm" pending>
        Save
      </Button>
      <Button variant="destructive">Import</Button>
      <Button variant="destructive" pending pendingLabel="Importing">
        Import
      </Button>
      <Button size="icon" variant="ghost" aria-label="Add">
        <PlusIcon />
      </Button>
      <Button size="icon" variant="ghost" aria-label="Add language" pending>
        <PlusIcon />
      </Button>
    </div>
  ),
  play: async ({ canvas }) => {
    const [idle, pending] = canvas.getAllByRole("button", { name: "Create project" });
    await expect(pending).toHaveAttribute("aria-busy", "true");
    await expect(pending!.offsetWidth).toBe(idle!.offsetWidth);
    await expect(pending!.offsetHeight).toBe(idle!.offsetHeight);
  },
};

/** Unavailable, and here is why: on hover, on keyboard focus and on a tap. */
export const DisabledReason: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3 p-16">
      {buttonVariants.map((variant) => (
        <Button key={variant} variant={variant} disabledReason="Disconnect the other TMS first.">
          {variant}
        </Button>
      ))}
    </div>
  ),
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "default" });
    const outline = canvas.getByRole("button", { name: "outline" });
    const resting = getComputedStyle(outline).backgroundColor;

    await userEvent.tab();
    await expect(button).toHaveFocus();
    await waitFor(() => expect(screen.getByRole("tooltip")).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());

    await userEvent.hover(outline);
    await waitFor(() => expect(screen.getByRole("tooltip")).toBeVisible());
    await expect(getComputedStyle(outline).backgroundColor).toBe(resting);
  },
};
