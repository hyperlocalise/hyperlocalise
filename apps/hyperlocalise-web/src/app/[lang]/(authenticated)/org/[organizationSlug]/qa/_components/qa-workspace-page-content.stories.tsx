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
import { qaOrganizationSlug } from "@/components/qa/qa.fixture";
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
    canSendToLinear: true,
  },
} satisfies Meta<typeof QaWorkspacePageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Translation QA" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText(/last completed scan/)).toBeInTheDocument();
    const overview = within(await canvas.findByRole("region", { name: "QA overview" }));
    await expect(await overview.findByText("1 of 4")).toBeInTheDocument();
    await expect(
      await overview.findByText("1 failed · 1 in progress · 1 not scanned"),
    ).toBeInTheDocument();
    await waitFor(async () =>
      expect(await overview.findAllByText("Across 1 scanned project")).toHaveLength(2),
    );
    await expect(await overview.findByText("128")).toBeInTheDocument();
    await expect(overview.queryByRole("region", { name: "Findings by check" })).toBeNull();
    await userEvent.click(await overview.findByRole("button", { name: "Show charts" }));
    await expect(
      await overview.findByRole("img", { name: "Findings by language: de-DE 3, fr-FR 2" }),
    ).toBeInTheDocument();
    await expect(
      await overview.findByRole("img", {
        name: "Errors and warnings by project: Website localization 5",
      }),
    ).toBeInTheDocument();
    await expect(
      await overview.findByRole("region", { name: "Findings by check" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("1 project needs attention")).toBeInTheDocument();
    await expect(
      await canvas.findByRole("button", { name: "Review projects" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    // No filters are on, so there is nothing to clear.
    await expect(await canvas.findByRole("button", { name: "Filter findings" })).toBeEnabled();
    await expect(canvas.queryByRole("button", { name: "Clear all" })).not.toBeInTheDocument();
    await expect(await canvas.findByRole("radio", { name: "Open" })).toBeChecked();
    await expect(await canvas.findByRole("status")).toHaveTextContent("4 findings");
    await expect(
      await canvas.findByText("The translation is missing {count}."),
    ).toBeInTheDocument();
    for (const toggle of canvas.getAllByRole("button", { name: /^Show or hide details for / })) {
      await userEvent.click(toggle);
    }
    await expect(await canvas.findByText("Issue WEB-14")).toBeInTheDocument();
    await expect(await canvas.findByText("Needs recheck")).toBeInTheDocument();
    await expect(await canvas.findByText("Showing 4 of 4 findings")).toBeInTheDocument();
    await expect(
      await canvas.findByRole("checkbox", { name: "Select all open (3)" }),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /Create issues/ })).not.toBeInTheDocument();
    await expect(
      (await canvas.findAllByRole("link", { name: "Fix in editor" })).length,
    ).toBeGreaterThan(0);

    await userEvent.click((await canvas.findAllByRole("button", { name: "Show spaces" }))[0]!);
    await expect(
      (await canvas.findAllByRole("button", { name: "Hide spaces" }))[0],
    ).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(await canvas.findByRole("tab", { name: "Projects" }));
    await expect(
      await canvas.findByRole("heading", { name: "Website localization" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Up to date")).toBeInTheDocument();
    await expect(await canvas.findByText("Scanning")).toBeInTheDocument();
    await expect(await canvas.findByText("Not scanned")).toBeInTheDocument();
    await expect(
      await canvas.findByText("The scan stopped while checking translations."),
    ).toBeInTheDocument();
    await waitFor(async () =>
      expect(await canvas.findAllByRole("link", { name: "Open QA" })).toHaveLength(3),
    );
    await expect(await canvas.findByRole("link", { name: "Run first scan" })).toBeInTheDocument();
    await expect(
      (await canvas.findAllByRole("heading", { level: 3 })).map((heading) => heading.textContent),
    ).toEqual(["Release notes", "Website localization", "Mobile app", "Help center"]);
    await waitFor(async () => expect(await canvas.findAllByText("Daily")).toHaveLength(2));
    await expect(canvasElement.querySelector("table")).toBeNull();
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
      await canvas.findByRole("button", { name: /^Remove filter Projects: / }),
    ).toBeInTheDocument();
  },
};

export const ReadOnly: Story = {
  args: {
    canPromoteFindings: false,
    canSendToLinear: false,
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /Create issues/ })).not.toBeInTheDocument();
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
          canvas.getByText("Could not load QA results. Retry to see the current state."),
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
          canvas.getByText("Could not load QA results. Retry to see the current state."),
        ).toBeInTheDocument(),
      { timeout: 15_000 },
    );
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  },
};

/** A long run of one check in one locale: rows stay one line each until opened. */
export const ManyFindings: Story = {
  parameters: {
    msw: {
      handlers: qaWorkspaceManyFindingsMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("nbsp0Key0")).toBeInTheDocument();
    const toggle = await canvas.findByRole("button", {
      name: "Show or hide details for nbsp1Key7",
    });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(await canvas.findByRole("button", { name: "Hide spaces" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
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

export const FilterByLanguage: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("checkout.pay_now")).toBeInTheDocument();
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Filter findings" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "Language" }));
    await userEvent.click(await body.findByRole("menuitemradio", { name: "de-DE" }));
    await userEvent.keyboard("{Escape}{Escape}");
    await waitFor(() => expect(canvas.queryByText("checkout.pay_now")).not.toBeInTheDocument());
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await expect(canvas.queryByText("auth.sign_in")).not.toBeInTheDocument();
    await userEvent.click(
      await canvas.findByRole("button", { name: "Remove filter Language: de-DE" }),
    );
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
      await canvas.findByRole("button", {
        name: "Show or hide details for dashboard.reviews.pending",
      }),
    );
    await userEvent.click((await canvas.findAllByRole("button", { name: "Ignore" }))[0]!);
    await userEvent.click(await body.findByRole("menuitem", { name: "Not a real issue" }));
    await waitFor(() =>
      expect(canvas.queryByText("dashboard.reviews.pending")).not.toBeInTheDocument(),
    );
  },
};

export const IgnoreFindingWithCustomReason: Story = {
  // This story changes findings, so it needs its own copy of them.
  parameters: { msw: { handlers: createQaMswHandlers() } },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Show or hide details for dashboard.reviews.pending",
      }),
    );
    await userEvent.click((await canvas.findAllByRole("button", { name: "Ignore" }))[0]!);
    await userEvent.click(await body.findByRole("menuitem", { name: "Other reason…" }));
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "Reason for ignoring" }),
      "False positive",
    );
    await userEvent.click(await canvas.findByRole("button", { name: "Ignore finding" }));
    await waitFor(() =>
      expect(canvas.queryByText("dashboard.reviews.pending")).not.toBeInTheDocument(),
    );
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
    await userEvent.click(await canvas.findByRole("button", { name: "Create issues (2)" }));
    // Each finding names its new issue in its details.
    for (const key of ["dashboard.reviews.pending", "checkout.pay_now"]) {
      await userEvent.click(
        await canvas.findByRole("button", { name: `Show or hide details for ${key}` }),
      );
    }
    await expect(await canvas.findByText("Issue WEB-21")).toBeInTheDocument();
    await expect(await canvas.findByText("Issue WEB-22")).toBeInTheDocument();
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
    await userEvent.click(
      await canvas.findByRole("button", { name: "Show or hide details for billing.plan.credit" }),
    );
    await expect(await canvas.findByRole("radio", { name: "Open" })).toBeChecked();
    await expect(await canvas.findByLabelText("Non-breaking space")).toBeInTheDocument();
    await expect(await canvas.findByText("Error")).toBeInTheDocument();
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

/** The page inside the app, for pictures. */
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
