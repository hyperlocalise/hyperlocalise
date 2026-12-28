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
  CaretDownIcon,
  FunnelSimpleIcon,
  GitPullRequestIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Button, ButtonChevron, ButtonCount, ButtonIndicator } from "./button";
import { ButtonGroup, ButtonGroupSeparator } from "./button-group";
import { Box } from "./layout/box";
import { ForwardIcon } from "@/components/ui/app-icons";
import { Column } from "@/components/ui/layout/column";
import { Grid } from "./layout/grid";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { Text } from "./typography";

const buttonVariants = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
  "pill",
  "quiet",
  "field",
  "floating",
  "gold",
] as const;
const textSizes = ["xs", "compact", "sm", "default", "lg"] as const;
const iconSizes = ["icon-2xs", "icon-xs", "icon-compact", "icon-sm", "icon", "icon-lg"] as const;

const meta = {
  title: "UI/Button",
  component: Button,
  tags: ["autodocs"],
  args: { children: "Create project", onClick: fn() },
  argTypes: {
    variant: { control: "select", options: buttonVariants },
    size: { control: "select", options: [...textSizes, ...iconSizes] },
    width: {
      control: "inline-radio",
      options: ["content", "full", "full-on-mobile", "grow-on-mobile", "shrink"],
    },
    height: { control: "inline-radio", options: ["content", "line", "full"] },
    shape: { control: "inline-radio", options: ["rounded", "pill", "square"] },
    align: { control: "inline-radio", options: ["start", "center", "between"] },
    tone: {
      control: "inline-radio",
      options: [
        "default",
        "content",
        "muted",
        "primary",
        "warning",
        "critical",
        "critical-on-hover",
      ],
    },
    selfAlign: { control: "inline-radio", options: ["start", "center", "end"] },
    weight: { control: "inline-radio", options: ["medium", "regular"] },
    font: { control: "inline-radio", options: ["sans", "mono"] },
    underline: { control: "inline-radio", options: ["hover", "always"] },
    flushStart: { control: "boolean" },
    corner: { control: "inline-radio", options: ["outside", "flush", "near", "inset"] },
    revealOnHover: { control: "boolean" },
    surface: { control: "inline-radio", options: ["dark", "neutral"] },
    disabledLook: { control: "inline-radio", options: ["dimmed", "plain", "hidden"] },
    iconSize: { control: "inline-radio", options: ["medium", "large"] },
    children: { control: "text" },
    pendingLabel: { control: "text" },
    disabledReason: { control: "text" },
    onClick: { control: false },
    render: { control: false },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The main action of a page, dialog or form. Use one of these per view, and `outline` beside it. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Create project" }));
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};

/**
 * How much a button asks for attention. `default` is the main action, `outline` and `secondary` go
 * beside it, and `ghost` and `quiet` suit toolbars and rows. `destructive` is for actions that
 * remove something, and `link` sits in running text.
 */
export const Variants: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center" wrap="wrap">
      {buttonVariants.map((variant) => (
        <Button key={variant} variant={variant}>
          {variant}
        </Button>
      ))}
    </Row>
  ),
};

/** Match the size of the controls beside it. `compact` and `xs` are for dense areas like the editor. */
export const Sizes: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center" wrap="wrap">
      {textSizes.map((size) => (
        <Button key={size} size={size}>
          {size}
        </Button>
      ))}
    </Row>
  ),
};

/** Mark the icon with `data-icon`, so the padding on its side gets smaller. */
export const WithIcon: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center" wrap="wrap">
      <Button>
        <PlusIcon data-icon="inline-start" />
        Add language
      </Button>
      <Button variant="outline">
        Open pull request
        <GitPullRequestIcon data-icon="inline-end" />
      </Button>
    </Row>
  ),
};

/** Always give it an `aria-label`, because an icon has no name of its own. */
export const IconOnly: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center" wrap="wrap">
      {iconSizes.map((size) => (
        <Button key={size} size={size} variant="outline" aria-label={`Open project, ${size}`}>
          <ForwardIcon />
        </Button>
      ))}
    </Row>
  ),
};

/** Goes to another page. Pass the link to `render`, so it stays a real link that opens in a new tab. */
export const AsLink: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center" wrap="wrap">
      <Button render={<a href="#projects" />} variant="outline">
        View projects
      </Button>
      <Button disabled render={<a href="#projects" />} variant="outline">
        Unavailable link
      </Button>
    </Row>
  ),
};

/** A `link` button for an action inside a sentence. It takes no button height or padding. */
export const InText: Story = {
  render: () => (
    <Text tone="subtle">
      Push failed. <Button variant="link">Try again</Button> or{" "}
      <Button size="xs" variant="link">
        view details
      </Button>
      .
    </Text>
  ),
};

/** A filter that is on or off. Set `aria-pressed`, and add a `ButtonCount` to say how many match. */
export const Toggle: Story = {
  render: () => (
    <Row spacing="1u" alignY="center" wrap="wrap">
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
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Open" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};

/** Round toolbar buttons. `data-active` marks an applied filter, and `ButtonIndicator` adds a dot. */
export const Toolbar: Story = {
  render: () => (
    <Row spacing="1u" alignY="center" wrap="wrap">
      <Button aria-label="Search" size="icon-sm" variant="pill">
        <MagnifyingGlassIcon />
      </Button>
      <Button aria-label="Filter (applied)" data-active size="icon-sm" variant="pill">
        <FunnelSimpleIcon />
      </Button>
      <Button aria-label="Display options (changed)" size="icon-sm" variant="pill">
        <SlidersHorizontalIcon />
        <ButtonIndicator />
      </Button>
    </Row>
  ),
};

/** `quiet` at `compact` size, for panel headers and row actions in the editor. */
export const Dense: Story = {
  render: () => (
    <Row spacing="1u" alignY="center" wrap="wrap">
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
      <Button aria-label="Search" aria-pressed size="icon-compact" variant="quiet">
        <MagnifyingGlassIcon />
      </Button>
    </Row>
  ),
};

/** Opens a menu. `ButtonChevron` says so, and turns over while the menu is open. */
export const OpensMenu: Story = {
  render: () => (
    <Row spacing="1u" alignY="center" wrap="wrap">
      <Button aria-haspopup="menu" variant="outline">
        Import
        <ButtonChevron />
      </Button>
      <Button aria-expanded aria-haspopup="menu" variant="outline">
        Export
        <ButtonChevron />
      </Button>
    </Row>
  ),
};

/** The usual action, with related ones in a menu beside it. */
export const Split: Story = {
  render: () => (
    <ButtonGroup>
      <Button>
        <PlusIcon data-icon="inline-start" />
        Query
      </Button>
      <ButtonGroupSeparator />
      <Button aria-haspopup="menu" aria-label="More create options" size="icon">
        <CaretDownIcon />
      </Button>
    </ButtonGroup>
  ),
};

/** Fills its line, or only on phones, or keeps to its content where a parent would stretch it. */
export const Width: Story = {
  render: () => (
    <Box maxWidth="form">
      <Rows spacing="1.5u">
        <Button width="full">Full width</Button>
        <Button width="full-on-mobile">Full width on phones</Button>
        <Button width="content">Content width</Button>
        <Button width="full" variant="outline" align="between">
          Choose a project
          <ButtonChevron />
        </Button>
      </Rows>
    </Box>
  ),
  play: async ({ canvas }) => {
    const full = canvas.getByRole("button", { name: "Full width" });
    const content = canvas.getByRole("button", { name: "Content width" });
    await expect(full.offsetWidth).toBeGreaterThan(content.offsetWidth * 2);
  },
};

/** `flushStart` lines a `ghost` or `quiet` button up with the text above it, by its label. */
export const FlushStart: Story = {
  render: () => (
    <Rows spacing="0.5u">
      <Text size="small">Website localization</Text>
      <Button variant="quiet" size="sm" width="content" flushStart>
        Add description
      </Button>
      <Button variant="quiet" size="sm" width="content" flushStart>
        <PlusIcon data-icon="inline-start" />
        Add language
      </Button>
    </Rows>
  ),
};

/** Changes the text color without changing the variant, for less or more weight in a row. */
export const Tone: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center" wrap="wrap">
      <Button variant="link" tone="muted" underline="always">
        Learn more
      </Button>
      <Button variant="ghost" tone="critical">
        Remove
      </Button>
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Learn more" })).toHaveStyle({
      textDecorationLine: "underline",
    });
  },
};

/** `selfAlign` places the button where its row or column has free space. */
export const SelfAlign: Story = {
  render: () => (
    <Box maxWidth="form">
      <Rows spacing="2u">
        <Row spacing="1u" alignY="center">
          <Text size="small">12 files selected</Text>
          <Button variant="ghost" size="sm" selfAlign="end">
            Clear
          </Button>
        </Row>
        <Button variant="outline" size="sm" selfAlign="center">
          Load older changes
        </Button>
      </Rows>
    </Box>
  ),
  play: async ({ canvas }) => {
    const clear = canvas.getByRole("button", { name: "Clear" });
    const load = canvas.getByRole("button", { name: "Load older changes" });
    await expect(clear).toHaveClass("ms-auto");
    await expect(load.offsetWidth).toBeLessThan(load.parentElement!.offsetWidth / 2);
  },
};

/**
 * `field` shows a value someone chose and opens a picker, with `tone="muted"` for a placeholder and
 * `tone="warning"` for a choice that is still needed. In running text and in lists of properties a
 * value stays plain: `link` with `weight="regular"`, or `height="line"`. `font="mono"` is for paths,
 * keys and times.
 */
export const ShowsAValue: Story = {
  render: () => (
    <Box maxWidth="form">
      <Rows spacing="1.5u">
        <Button variant="field" width="full">
          French (France)
          <CaretDownIcon data-icon="inline-end" aria-hidden />
        </Button>
        <Button variant="field" width="full" tone="muted">
          Choose a channel
          <CaretDownIcon data-icon="inline-end" aria-hidden />
        </Button>
        <Button variant="field" width="full" tone="warning">
          Choose what this column holds
          <CaretDownIcon data-icon="inline-end" aria-hidden />
        </Button>
        <Row spacing="1u" alignY="center">
          <Text size="small" tone="subtle">
            Due
          </Text>
          <Button variant="ghost" size="sm" weight="regular" height="line">
            24 Dec 2026
          </Button>
          <Button variant="link" tone="muted" weight="regular">
            Ada Lovelace
          </Button>
          <Button variant="outline" size="xs" font="mono">
            locales/**/*.json
          </Button>
        </Row>
      </Rows>
    </Box>
  ),
  play: async ({ canvas }) => {
    const due = canvas.getByRole("button", { name: "24 Dec 2026" });
    const field = canvas.getByRole("button", { name: "French (France)" });
    await expect(field.offsetWidth).toBe(field.parentElement!.offsetWidth);
    await expect(due.parentElement!.offsetHeight).toBeLessThan(due.offsetHeight);
  },
};

/** `height="content"` wraps a long label or a second line and grows with it. */
export const GrowsWithItsText: Story = {
  render: () => (
    <Grid columns={2} spacing="1u">
      <Button variant="outline" size="lg" align="start" height="content">
        <Rows tagName="span" spacing="0.25u">
          <Text tagName="span" size="inherit">
            Create a project
          </Text>
          <Text tagName="span" size="xsmall" weight="regular" tone="inherit">
            Named after the domain, with every language the site already has
          </Text>
        </Rows>
      </Button>
      <Button variant="outline" size="lg" align="start" height="content">
        Later
      </Button>
    </Grid>
  ),
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: /Create a project/ });
    await expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth);
    await expect(button.offsetHeight).toBeGreaterThan(40);
  },
};

/** `width="shrink"` gives way where there is no room, so the text inside is cut off. */
export const Shrinks: Story = {
  render: () => (
    <Column width="12rem">
      <Row spacing="1u">
        <Button variant="outline" size="sm" width="shrink">
          <Text tagName="span" size="inherit" minWidth="0" lineClamp={1}>
            Marketing website and help centre
          </Text>
        </Button>
        <Button size="sm">Open</Button>
      </Row>
    </Column>
  ),
  play: async ({ canvas }) => {
    const open = canvas.getByRole("button", { name: "Open" });
    const row = open.parentElement!;
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  },
};

/** An open or pressed `ghost` or `quiet` button is filled. `data-active` marks a filter that is on. */
export const PressedAndActive: Story = {
  render: () => (
    <Row spacing="1u" width="auto">
      <Button variant="ghost" size="sm" aria-pressed>
        Unread
      </Button>
      <Button variant="ghost" size="sm" aria-pressed={false}>
        All
      </Button>
      <Button variant="quiet" size="sm" data-active="">
        Review step
      </Button>
      <Button variant="outline" size="sm" tone="warning" aria-pressed>
        Warning
      </Button>
      <Button variant="destructive" size="sm" aria-pressed>
        Error
      </Button>
    </Row>
  ),
};

/** `corner` puts a button in the top corner of a picture or a panel, which must be positioned. */
export const Corner: Story = {
  render: () => (
    <Row spacing="4u" wrap="wrap">
      {(["outside", "flush", "near", "inset"] as const).map((corner) => (
        <Box
          key={corner}
          position="relative"
          background="muted"
          borderRadius="standard"
          padding="6u"
        >
          <Text size="small">{corner}</Text>
          <Button
            corner={corner}
            variant="floating"
            shape="pill"
            size="icon-xs"
            aria-label={`Remove ${corner}`}
          >
            <XIcon />
          </Button>
        </Box>
      ))}
    </Row>
  ),
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "Remove flush" });
    await expect(button.getBoundingClientRect().top).toBe(
      button.parentElement!.getBoundingClientRect().top,
    );
  },
};

/**
 * `revealOnHover` hides an extra action until its row is pointed at, or until the keyboard reaches
 * it. Give the row the class `group`.
 */
export const RevealOnHover: Story = {
  render: () => (
    <div className="group flex items-center gap-2 rounded-lg border p-2 text-sm">
      Bonjour
      <Button size="xs" variant="ghost" revealOnHover>
        Insert
      </Button>
    </div>
  ),
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "Insert" });
    await expect(button).toHaveStyle({ opacity: "0" });
    await userEvent.tab();
    await expect(button).toHaveFocus();
    await waitFor(() => expect(button).toHaveStyle({ opacity: "1" }));
  },
};

/** `surface="dark"` is for a dark picture. `surface="neutral"` is for the bar of selected rows. */
export const OnDark: Story = {
  render: () => (
    <Rows spacing="2u">
      <div className="flex flex-wrap gap-2 rounded-lg bg-[#172541] p-4">
        <Button surface="dark">Request demo</Button>
        <Button surface="dark" variant="outline">
          See pricing
        </Button>
        <Button surface="dark" variant="ghost">
          Zoom in
        </Button>
        <Button variant="gold">Start for free</Button>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-neutral-solid p-2 text-sm text-neutral-foreground">
        <Button surface="neutral" variant="link">
          Clear
        </Button>
        <Button surface="neutral" variant="ghost" size="compact">
          Change status
        </Button>
        <Button surface="neutral" variant="ghost" size="compact" tone="critical">
          Delete
        </Button>
      </div>
    </Rows>
  ),
};

/** How it looks while it can't be used: `plain` stays easy to read, and `hidden` keeps its place. */
export const DisabledLook: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center">
      <Button variant="outline" disabled>
        Dimmed
      </Button>
      <Button variant="ghost" weight="regular" disabled disabledLook="plain">
        Plain
      </Button>
      <Button variant="outline" disabled disabledLook="hidden">
        Hidden
      </Button>
      <Button variant="outline">After it</Button>
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Plain" })).toHaveStyle({ opacity: "1" });
    await expect(canvas.getByRole("button", { name: "Hidden" })).toHaveStyle({ opacity: "0" });
  },
};

/** The action is running. Keep the button in place: it holds its width and keeps focus. */
export const Pending: Story = {
  render: () => (
    <Grid columns={["auto", "fill"]} spacing="1.5u" alignX="start" alignY="center">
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
    </Grid>
  ),
  play: async ({ canvas }) => {
    const [idle, pending] = canvas.getAllByRole("button", { name: "Create project" });
    await expect(pending).toHaveAttribute("aria-busy", "true");
    await expect(pending!.offsetWidth).toBe(idle!.offsetWidth);
    await expect(pending!.offsetHeight).toBe(idle!.offsetHeight);
  },
};

/** The action just worked. Get `done` from `useDoneMark`, which takes it away after two seconds. */
export const Done: Story = {
  render: () => (
    <Grid columns={["auto", "fill"]} spacing="1.5u" alignX="start" alignY="center">
      <Button>
        <PlusIcon data-icon="inline-start" />
        Save changes
      </Button>
      <Button disabled done="Saved">
        <PlusIcon data-icon="inline-start" />
        Save changes
      </Button>
      <Button variant="outline" size="sm">
        Save changes
      </Button>
      <Button variant="outline" size="sm" done="Saved">
        Save changes
      </Button>
    </Grid>
  ),
  play: async ({ canvas }) => {
    const [rest, done] = canvas.getAllByRole("button", { name: "Save changes" });
    await expect(done!.offsetWidth).toBe(rest!.offsetWidth);
    await expect(done!.offsetHeight).toBe(rest!.offsetHeight);
  },
};

/** Can't be used, and the reason is clear from the page. Otherwise pass `disabledReason`. */
export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Create project" })).toBeDisabled();
  },
};

/** Can't be used, and here is why: on hover, on keyboard focus and on a tap. */
export const DisabledReason: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center" wrap="wrap">
      {buttonVariants.map((variant) => (
        <Button key={variant} variant={variant} disabledReason="Disconnect the other TMS first.">
          {variant}
        </Button>
      ))}
    </Row>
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
