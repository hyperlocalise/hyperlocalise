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
import { expect, userEvent, waitFor, within } from "storybook/test";

import { AppShellStoryFrame } from "@/components/app-shell/app-shell.stories.fixture";
import { autumnMswHandlers } from "@/components/billing/autumn-msw-handlers";
import { qaOrganizationSlug } from "@/packages/qa/reviewing-findings/qa-findings.fixture";
import {
  createQaMswHandlers,
  qaDemoMswHandlers,
  qaWorstCaseMswHandlers,
  qaWorkspaceEmptyMswHandlers,
  qaWorkspaceErrorMswHandlers,
  qaWorkspaceFindingsErrorMswHandlers,
  qaWorkspaceLoadMoreMswHandlers,
  qaWorkspaceLoadingMswHandlers,
  qaWorkspaceManyFindingsMswHandlers,
  qaWorkspaceMswHandlers,
  qaWorkspaceNoCompletedScanMswHandlers,
  qaWorkspaceWhitespaceMswHandlers,
} from "@/components/qa/qa-msw-handlers";

import { QaWorkspacePageContent } from "./qa-workspace-page-content";

const meta = {
  title: "App/QA/Workspace",
  component: QaWorkspacePageContent,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${qaOrganizationSlug}/qa`,
      },
    },
    msw: {
      handlers: qaWorkspaceMswHandlers,
    },
  },
  args: {
    organizationSlug: qaOrganizationSlug,
    canPromoteFindings: true,
    canSendToIssueTracker: true,
  },
} satisfies Meta<typeof QaWorkspacePageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Translation QA" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText(/latest completed scan of every/)).toBeInTheDocument();
    const overview = within(await canvas.findByRole("region", { name: "QA overview" }));
    await expect(await overview.findByText("1 of 4")).toBeInTheDocument();
    for (const state of ["Up to date", "Failed", "Scanning", "Not scanned"]) {
      await expect(await overview.findByText(state)).toBeInTheDocument();
    }
    await expect(await overview.findByText("Across 1 scanned project")).toBeInTheDocument();
    // The website project is the only one with a completed scan, so its name is in three graphs.
    await expect(await overview.findAllByText("Website localization")).toHaveLength(3);
    const breakdown = within(canvas.getByRole("complementary", { name: "Breakdown of findings" }));
    for (const section of ["Severity", "Check", "Language", "Projects"]) {
      await expect(await breakdown.findByRole("region", { name: section })).toBeInTheDocument();
    }
    await expect(await canvas.findByText("1 project needs attention")).toBeInTheDocument();
    await expect(
      await canvas.findByRole("button", { name: "Review projects" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    // No filters are on, so there is nothing to clear.
    await expect(canvas.queryByRole("button", { name: "Clear all" })).not.toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Open" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(await canvas.findByRole("status")).toHaveTextContent("4 findings");
    await expect(
      await canvas.findByText("The translation is missing {count}."),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Query WEB-14")).toBeInTheDocument();
    await expect(await canvas.findByText("Needs recheck")).toBeInTheDocument();
    await expect(await canvas.findByText("Showing 4 of 4 findings")).toBeInTheDocument();
    await expect(
      await canvas.findByRole("checkbox", { name: "Select all open (3)" }),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /Create queries/ })).not.toBeInTheDocument();
    await expect(
      (await canvas.findAllByRole("link", { name: "Fix in editor" })).length,
    ).toBeGreaterThan(0);

    await userEvent.click(await canvas.findByRole("tab", { name: "Projects" }));
    const projects = within(await canvas.findByRole("table", { name: "Projects" }));
    // Projects whose scan failed come first, then the ones with the most to fix.
    for (const [index, name] of [
      /^Release notes .* The scan stopped while checking translations\. .* Open QA$/,
      /^Website localization Daily 2 3 Up to date .* Open QA$/,
      /^Mobile app Manual .* Scanning Never .* Open QA$/,
      /^Help center Manual .* Not scanned Never .* Run first scan$/,
    ].entries()) {
      // The first row holds the column names.
      await expect(projects.getAllByRole("row")[index + 1]).toHaveAccessibleName(name);
    }
    await expect(projects.getAllByRole("link", { name: "Settings" })).toHaveLength(4);
  },
};

export const ViewProjectFindings: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("tab", { name: "Projects" }));
    await userEvent.click((await canvas.findAllByRole("button", { name: "View findings" }))[1]!);
    await expect(await canvas.findByRole("tab", { name: "Findings" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      await canvas.findByRole("button", { name: "Remove Projects filter" }),
    ).toBeInTheDocument();
  },
};

export const ReadOnly: Story = {
  args: {
    canPromoteFindings: false,
    canSendToIssueTracker: false,
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /Create queries/ })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Ignore" })).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("checkbox", { name: /Select all open/ }),
    ).not.toBeInTheDocument();
  },
};

export const Empty: Story = {
  parameters: {
    msw: {
      handlers: qaWorkspaceEmptyMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("No scan has completed yet, so there are no findings to show."),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Clear all" })).not.toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("tab", { name: "Projects" }));
    await expect(await canvas.findByText("No projects to check yet")).toBeInTheDocument();
  },
};

/** A failed first scan must not read as a clean workspace. */
export const NoCompletedScan: Story = {
  parameters: {
    msw: {
      handlers: qaWorkspaceNoCompletedScanMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("1 project needs attention")).toBeInTheDocument();
    await expect(
      await canvas.findByText("No scan has completed yet, so there are no findings to show."),
    ).toBeInTheDocument();
    await expect(
      canvas.queryByText("No issues found by the completed checks."),
    ).not.toBeInTheDocument();
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: qaWorkspaceLoadingMswHandlers,
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("heading", { name: "Translation QA" })).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(
      0,
    );
    await expect(canvas.queryByText("dashboard.reviews.pending")).not.toBeInTheDocument();
  },
};

export const LoadError: Story = {
  parameters: {
    msw: {
      handlers: qaWorkspaceErrorMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await waitFor(
      () =>
        expect(
          canvas.getByText("Couldn't load QA results. Try again to see the current state."),
        ).toBeInTheDocument(),
      { timeout: 15_000 },
    );
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  },
};

export const FindingsError: Story = {
  parameters: {
    msw: {
      handlers: qaWorkspaceFindingsErrorMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await waitFor(
      () =>
        expect(
          canvas.getByText("Couldn't load QA results. Try again to see the current state."),
        ).toBeInTheDocument(),
      { timeout: 15_000 },
    );
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  },
};

/** A long run of one check in one locale. */
export const ManyFindings: Story = {
  parameters: {
    msw: {
      handlers: qaWorkspaceManyFindingsMswHandlers,
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("nbsp0Key0")).toBeInTheDocument();
    const toggle = await canvas.findByRole("button", { name: / nbsp1Key7$/ });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    // The marks for spaces start on for a whitespace finding.
    await userEvent.click(
      await canvas.findByRole("button", { name: "More actions for this finding" }),
    );
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: "Hide spaces",
      }),
    ).toBeInTheDocument();
  },
};

export const LoadMore: Story = {
  parameters: {
    msw: {
      handlers: qaWorkspaceLoadMoreMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await expect(canvas.queryByText("checkout.pay_now")).not.toBeInTheDocument();
    await expect(canvas.getByText("Showing 1 of 4 findings")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Load more" }));
    await expect(await canvas.findByText("checkout.pay_now")).toBeInTheDocument();
    await expect(canvas.getByText("Showing 4 of 4 findings")).toBeInTheDocument();
  },
};

export const SearchFindings: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("checkout.pay_now")).toBeInTheDocument();
    // The page's own search field takes the slash key.
    await userEvent.keyboard("/");
    const search = canvas.getByRole("searchbox", { name: "Search findings" });
    await expect(search).toHaveFocus();
    await userEvent.type(search, "PAY_now");
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("1 finding"));
    await expect(canvas.getByText("pay_now", { selector: "mark" }).parentElement).toHaveTextContent(
      "checkout.pay_now",
    );
    await expect(canvas.queryByText("dashboard.reviews.pending")).not.toBeInTheDocument();

    await userEvent.clear(search);
    await userEvent.type(search, "nowhere");
    await expect(await canvas.findByText("No findings match “nowhere”")).toBeInTheDocument();
    await userEvent.click(canvas.getAllByRole("button", { name: "Clear search" }).at(-1)!);
    await expect(search).toHaveValue("");
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
  },
};

export const FilterByLanguage: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("checkout.pay_now")).toBeInTheDocument();
    const languages = within(await canvas.findByRole("region", { name: "Language" }));
    await userEvent.click(languages.getByRole("button", { name: /de.DE/ }));
    await waitFor(() => expect(canvas.queryByText("checkout.pay_now")).not.toBeInTheDocument());
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await expect(languages.getByRole("button", { name: /de.DE/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(await canvas.findByRole("button", { name: "Remove Language filter" }));
    await expect(await canvas.findByText("checkout.pay_now")).toBeInTheDocument();
  },
};

export const IgnoreFinding: Story = {
  // This story changes findings, so it needs its own copy of them.
  parameters: { msw: { handlers: createQaMswHandlers() } },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      (await canvas.findAllByRole("button", { name: / dashboard\.reviews\.pending$/ }))[0]!,
    );
    await userEvent.click((await canvas.findAllByRole("button", { name: "Ignore" }))[0]!);
    await userEvent.click(await body.findByRole("menuitem", { name: "Not a real issue" }));
    // The row stays and says so, with Undo.
    const undo = await canvas.findByRole("button", {
      name: "Undo for dashboard.reviews.pending",
    });
    await expect(within(undo.parentElement!).getByText("Ignored")).toBeInTheDocument();
  },
};

export const IgnoreFindingWithCustomReason: Story = {
  // This story changes findings, so it needs its own copy of them.
  parameters: { msw: { handlers: createQaMswHandlers() } },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      (await canvas.findAllByRole("button", { name: / dashboard\.reviews\.pending$/ }))[0]!,
    );
    await userEvent.click((await canvas.findAllByRole("button", { name: "Ignore" }))[0]!);
    await userEvent.click(await body.findByRole("menuitem", { name: "Other reason…" }));
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "Reason for ignoring" }),
      "False positive",
    );
    await userEvent.click(await canvas.findByRole("button", { name: "Ignore finding" }));
    // The row stays and says so, with Undo.
    const undo = await canvas.findByRole("button", {
      name: "Undo for dashboard.reviews.pending",
    });
    await expect(within(undo.parentElement!).getByText("Ignored")).toBeInTheDocument();
  },
};

export const BulkIgnore: Story = {
  // This story changes findings, so it needs its own copy of them.
  parameters: { msw: { handlers: createQaMswHandlers() } },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select all open (3)" }));
    await userEvent.click(canvas.getByRole("button", { name: "Ignore (3)" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "Brand or product term" }));
    await waitFor(() =>
      expect(canvas.queryByText("dashboard.reviews.pending")).not.toBeInTheDocument(),
    );
    await expect(canvas.queryByRole("button", { name: /Ignore \(/ })).not.toBeInTheDocument();
  },
};

export const PromoteFindings: Story = {
  // This story changes findings, so it needs its own copy of them.
  parameters: { msw: { handlers: createQaMswHandlers() } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("checkbox", { name: "Select all open (3)" }));
    await expect(await canvas.findByText("3 selected")).toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("button", { name: "Create queries (2)" }));
    // Each row names its new issue.
    await expect(await canvas.findByText("Query WEB-21")).toBeInTheDocument();
    await expect(await canvas.findByText("Query WEB-22")).toBeInTheDocument();
  },
};

export const WhitespaceMismatch: Story = {
  parameters: {
    msw: {
      handlers: qaWorkspaceWhitespaceMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("billing.plan.credit")).toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("button", { name: / billing\.plan\.credit$/ }));
    await expect(await canvas.findByRole("button", { name: "Open" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const details = within(await canvas.findByRole("complementary", { name: "Finding details" }));
    await expect(await details.findByLabelText("Non-breaking space")).toBeInTheDocument();
  },
};

/** Findings as a specialist meets them: one string can fail several checks. */
export const Demo: Story = {
  parameters: { msw: { handlers: qaDemoMswHandlers } },
};

/** The longest names and texts, the largest counts and the languages that break layouts. */
export const WorstCase: Story = {
  parameters: { msw: { handlers: qaWorstCaseMswHandlers } },
};

/** The page inside the app. */
export const InApp: Story = {
  parameters: {
    nextjs: { appDirectory: true, navigation: { pathname: "/org/acme/qa" } },
    msw: { handlers: [...autumnMswHandlers(), ...qaDemoMswHandlers] },
  },
  args: { organizationSlug: "acme" },
  decorators: [
    (Story) => (
      <AppShellStoryFrame>
        <Story />
      </AppShellStoryFrame>
    ),
  ],
};
