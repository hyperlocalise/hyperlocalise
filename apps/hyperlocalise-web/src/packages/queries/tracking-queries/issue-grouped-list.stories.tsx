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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";

import { IssueAssigneePicker } from "./issue-assignee-picker";
import { IssueGroupedList } from "./issue-grouped-list";
import {
  listedIssueFixture,
  listedIssuesFixture,
  listedIssuesSummaryFixture,
  assignableMembersFixture,
  storyIssueEditing,
} from "./listed-issues.fixture";

const meta = {
  title: "Packages/Queries/Tracking queries/Issue Grouped List",
  component: IssueGroupedList,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    issues: listedIssuesFixture,
    summary: listedIssuesSummaryFixture,
    renderIssueLink: ({ issue, children, ...link }) => (
      <a href={`#${issue.identifier}`} {...link}>
        {children}
      </a>
    ),
    renderProjectLink: ({ issue, children, ...link }) => (
      <a href={`#${issue.projectId}`} {...link}>
        {children}
      </a>
    ),
    renderAssignee: ({ issue, disabled }) => (
      <IssueAssigneePicker
        size="sm"
        value={issue.assigneeUserId}
        currentLabel={issue.assignee}
        members={assignableMembersFixture}
        disabled={disabled}
        onChange={fn()}
      />
    ),
    renderMenuLink: ({ issue, to }) =>
      to === "query" || issue.targetLocale ? (
        <a href={`#${issue.identifier}${to === "editor" ? "-editor" : ""}`} />
      ) : null,
    isLoading: false,
    isError: false,
    empty: "No issues",
    error: "Failed to load",
    onIssueActivate: fn(),
  },
} satisfies Meta<typeof IssueGroupedList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MultiStatus: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByText("Open")).toBeInTheDocument();
    await expect(canvas.getByText("In progress")).toBeInTheDocument();
    await expect(canvas.getByText("Resolved")).toBeInTheDocument();
    await expect(canvas.getByText("Source string needs context")).toBeInTheDocument();
    await expect(canvasElement.querySelector("table")).toBeNull();
  },
};

const onSetStatus = fn();

/**
 * A right-click on a query opens its menu, and so does the button at the end of its row. People who
 * edit queries change its status, assignee, priority and type from it.
 */
export const RightClick: Story = {
  args: { editing: storyIssueEditing(listedIssuesFixture, { onSetStatus }) },
  play: async ({ canvas }) => {
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: canvas.getByText("Source string needs context"),
    });
    const menu = await screen.findByRole("menu", {
      name: "Actions for Source string needs context",
    });
    await waitFor(() =>
      expect(within(menu).getByRole("menuitem", { name: /Assignee Otto Klein/ })).toBeVisible(),
    );
    await expect(within(menu).getByRole("menuitem", { name: /Priority P1/ })).toBeVisible();
    await userEvent.click(within(menu).getByRole("menuitem", { name: /Status Open/ }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Resolved" }));
    await expect(onSetStatus).toHaveBeenCalledWith("resolved");
  },
};

/** On a selected query the menu changes every selected query, and says how many. */
export const RightClickOnSelected: Story = {
  args: {
    selectionEnabled: true,
    isIssueSelected: ({ id }) => ["issue_1", "issue_2", "issue_3"].includes(id),
    // Each project has its own people.
    editing: storyIssueEditing(listedIssuesFixture, {
      selectedIds: ["issue_1", "issue_2", "issue_3"],
      people: null,
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.pointer({
      keys: "[MouseRight]",
      target: canvas.getByText("Source string needs context"),
    });
    const menu = await screen.findByRole("menu", { name: "Actions for 3 selected queries" });
    await waitFor(() => expect(within(menu).getByText("3 selected queries")).toBeVisible());
    await expect(within(menu).getByRole("menuitem", { name: /Status Mixed/ })).toBeVisible();
    await expect(within(menu).queryByRole("menuitem", { name: /Assignee/ })).toBeNull();
    await expect(within(menu).queryByRole("menuitem", { name: "Open query" })).toBeNull();
  },
};

export const CollapsedSection: Story = {
  play: async ({ canvas }) => {
    const openHeader = await canvas.findByRole("button", { name: /^Open/ });
    await userEvent.click(openHeader);
    await expect(canvas.queryByText("Source string needs context")).not.toBeInTheDocument();
    await expect(openHeader).toHaveAttribute("aria-expanded", "false");
  },
};

export const SingleStatus: Story = {
  args: {
    activeStatus: "resolved",
    issues: listedIssuesFixture.filter((issue) => issue.status === "resolved"),
    summary: {
      open: 0,
      inProgress: 0,
      resolved: 1,
      wontFix: 0,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("QA failure on hero headline")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /Collapse/i })).not.toBeInTheDocument();
  },
};

export const CollapsedThenSingleStatus: Story = {
  args: {
    activeStatus: "open",
    issues: listedIssuesFixture.filter((issue) => issue.status === "open"),
    summary: {
      open: 2,
      inProgress: 0,
      resolved: 0,
      wontFix: 0,
    },
  },
  play: async ({ canvas }) => {
    // Headers are hidden for a single-status filter, so a previously collapsed
    // Open group must still show its rows.
    await expect(canvas.getByText("Source string needs context")).toBeInTheDocument();
    await expect(canvas.getByText("Glossary violation in onboarding")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /Collapse/i })).not.toBeInTheDocument();
  },
};

export const Empty: Story = {
  args: {
    issues: [],
    summary: {
      open: 0,
      inProgress: 0,
      resolved: 0,
      wontFix: 0,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No issues")).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    issues: [],
    summary: undefined,
    isLoading: true,
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(
      0,
    );
  },
};

export const Error: Story = {
  args: {
    issues: [],
    summary: undefined,
    isError: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Failed to load")).toBeInTheDocument();
  },
};

/** The words that a search found, and where they are when the row doesn't show them. */
export const SearchMatches: Story = {
  args: {
    issues: [
      listedIssueFixture({ title: "Checkout button is too long in German" }),
      listedIssueFixture({
        id: "issue_2",
        identifier: "WEB-2",
        title: "Which form of address do we use here?",
        description: "This is the button people press at the end, below the checkout summary.",
      }),
      listedIssueFixture({
        id: "issue_3",
        identifier: "WEB-3",
        title: "Source string needs context",
        sourcePath: "apps/web/messages/checkout.json",
      }),
    ],
  },
  decorators: [
    (Story) => (
      <SearchMatchProvider matcher={wordsMatcher("button checkout")}>
        <Story />
      </SearchMatchProvider>
    ),
  ],
  play: async ({ canvasElement }) => {
    const marks = Array.from(
      canvasElement.querySelectorAll("mark[data-slot=search-match]"),
      (mark) => mark.textContent,
    );
    await expect(marks).toEqual(["Checkout", "button", "button", "checkout", "checkout"]);
    const places = Array.from(
      canvasElement.querySelectorAll("[data-slot=match-place]"),
      (place) => place.textContent,
    );
    await expect(places[0]).toContain("In description");
    await expect(places[1]).toContain("In file");
  },
};

export const NarrowRow: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  args: {
    issues: [
      listedIssueFixture({
        updatedAt: new Date(Date.now() - 60 * 86_400_000).toISOString(),
      }),
    ],
    summary: {
      open: 1,
      inProgress: 0,
      resolved: 0,
      wontFix: 0,
    },
  },
  play: async ({ canvas }) => {
    const date = canvas.getByRole("time");
    await waitFor(() => expect(date).toBeVisible());
    await expect(date.scrollWidth).toBeLessThanOrEqual(date.clientWidth);
    await expect(date.textContent?.length).toBeGreaterThan(0);
    await userEvent.hover(date);
    await expect(await screen.findByRole("tooltip")).toHaveTextContent(/\d{4}/);
  },
};

/** Ticked rows, and one that was just created. */
export const Selected: Story = {
  args: {
    selectionEnabled: true,
    isIssueSelected: (issue) => issue.identifier !== "APP-4",
    onIssueSelectionChange: fn(),
    newIssueId: listedIssuesFixture[1]!.id,
  },
  play: async ({ canvas, args }) => {
    const [first] = canvas.getAllByRole("checkbox");
    await expect(first!).toBeChecked();
    await userEvent.click(first!);
    await expect(args.onIssueSelectionChange).toHaveBeenCalled();
  },
};

/** The app says in the row that a change was not saved. */
export const NotSaved: Story = {
  args: {
    issues: [listedIssueFixture()],
    summary: { open: 1, inProgress: 0, resolved: 0, wontFix: 0 },
    renderAssignee: ({ failure }) => (
      <Button size="xs" variant="ghost" onClick={() => failure.show("Couldn't save changes")}>
        Assign
      </Button>
    ),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Assign" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't save changes");
  },
};

/** In a narrow panel, such as Queries beside the strings of the editor. */
export const Stacked: Story = {
  args: { layout: "stacked" },
  decorators: [
    (Story) => (
      <div className="w-72">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Source string needs context" })).toBeVisible();
  },
};
