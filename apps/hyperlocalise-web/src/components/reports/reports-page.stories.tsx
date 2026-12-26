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

import { ReportsPage } from "./reports-page";
import { reportsOrganizationSlug } from "./reports.fixture";
import { reportsLaraAiUsage } from "@/packages/reports/reading-reports/reports.fixture";
import { reportsMembers } from "@/packages/reports/filtering-reports/report-settings.fixture";
import {
  createReportsMswHandlers,
  reportsActivityErrorMswHandlers,
  reportsLoadingMswHandlers,
  reportsMemberMswHandlers,
  reportsMswHandlers,
} from "./reports-msw-handlers";

const pathname = `/org/${reportsOrganizationSlug}/reports`;

const meta = {
  title: "App/Reports/Page",
  component: ReportsPage,
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true, navigation: { pathname } },
    msw: { handlers: reportsMswHandlers },
  },
  args: { organizationSlug: reportsOrganizationSlug },
} satisfies Meta<typeof ReportsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Activity: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("48,210")).toBeInTheDocument();
    await expect(canvas.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Overview",
      "Output",
      "People",
      "Money",
    ]);
    await expect(canvas.getByRole("tab", { name: "Overview", selected: true })).toBeInTheDocument();
  },
};

export const DatesPicker: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /^Dates Last 28 days/ }));
    // The popover draws outside the story's own element.
    const page = within(document.body);
    await expect(await page.findByRole("list", { name: "Ready-made ranges" })).toBeInTheDocument();
    await expect(page.getAllByRole("grid")).toHaveLength(2);
  },
};

export const AiUsage: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: { pathname, query: { tab: "ai", ai2: "model" } },
    },
  },
  play: async ({ canvas }) => {
    const table = await canvas.findByRole("table", { name: "Breakdown" });
    await expect(within(table).getByText("openai/gpt-6-luna")).toBeInTheDocument();
    await expect(within(table).getAllByText("Own key")).toHaveLength(2);
  },
};

/** Lara counts source characters, not tokens: it adds a card, a column and a chart option. */
export const AiUsageWithLara: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: { pathname, query: { tab: "ai", ai: "model", measure: "characters" } },
    },
    msw: { handlers: createReportsMswHandlers({ aiUsage: reportsLaraAiUsage }) },
  },
  play: async ({ canvas }) => {
    const table = await canvas.findByRole("table", { name: "Breakdown" });
    await expect(within(table).getByText("Lara")).toBeInTheDocument();
    await expect(within(table).getByText("Characters")).toBeInTheDocument();
  },
};

export const FilteredContributors: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname,
        query: {
          tab: "contributors",
          project: "project_web",
          language: "de-DE",
          person: reportsMembers[0]!.userId,
        },
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    await expect(
      await canvas.findByRole("button", { name: "Person: Mina Park. Change" }),
    ).toBeInTheDocument();
    const page = within(document.body);
    await userEvent.click(canvas.getByRole("button", { name: "Filter 3" }));
    await userEvent.click(await page.findByRole("menuitem", { name: /^Task/ }));
    await expect(
      await page.findByRole("menuitemradio", { name: /Release 4.2 strings/ }),
    ).toBeInTheDocument();
  },
};

const savedView = {
  list: "reports",
  projectId: null,
  description: "",
  createdAt: "2026-12-24T00:00:00Z",
  updatedAt: "2026-12-24T00:00:00Z",
};

/** The person's views of every report sit above the open one's filters. A view opens its report. */
export const SavedViews: Story = {
  parameters: {
    msw: {
      handlers: createReportsMswHandlers({
        savedViews: [
          {
            ...savedView,
            id: "view_words",
            name: "German words",
            icon: { type: "icon", name: "translate", color: "periwinkle" },
            state: { tab: "words", range: "90", language: "de-DE" },
          },
          {
            ...savedView,
            id: "view_people",
            name: "Who worked last week",
            icon: null,
            state: { tab: "contributors", range: "7" },
          },
        ],
      }),
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "German words", pressed: false }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Who worked last week", pressed: false }),
    ).toBeInTheDocument();
  },
};

export const WordCountsByTask: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname,
        query: { tab: "words", group: "task", unit: "characters", per: "week" },
      },
    },
  },
  play: async ({ canvas }) => {
    const table = await canvas.findByRole("table", { name: "Word counts" });
    await expect(within(table).getByText("Help centre: billing articles")).toBeInTheDocument();
    await expect(within(table).getByText("No task (content editor)")).toBeInTheDocument();
  },
};

export const WordCountsByWeek: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: { pathname, query: { tab: "words", group: "week", per: "week" } },
    },
  },
  play: async ({ canvas }) => {
    const chart = await canvas.findByRole("region", { name: "Volume over time" });
    await expect(await within(chart).findByText("Help centre")).toBeInTheDocument();
    await expect(await canvas.findByRole("table", { name: "Word counts" })).toBeInTheDocument();
  },
};

export const WordCountsByMatchBand: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: { pathname, query: { tab: "words", split: "band", per: "week" } },
    },
  },
  play: async ({ canvas }) => {
    const chart = await canvas.findByRole("region", { name: "Volume over time" });
    await expect(await within(chart).findByText("100% and repetitions")).toBeInTheDocument();
    const bands = await canvas.findByRole("region", { name: "Match bands" });
    await expect(within(bands).getAllByRole("listitem")).toHaveLength(3);
  },
};

export const CostEstimate: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: { pathname, query: { tab: "estimate", tasks: "job_release,job_billing" } },
    },
  },
  play: async ({ canvas }) => {
    const table = await canvas.findByRole("table", { name: "Cost estimate" });
    await expect(within(table).getByText("No rate")).toBeInTheDocument();
    // The estimate covers the tasks chosen above it.
    await expect(
      await canvas.findAllByRole("button", { name: /^Remove (?!.*filter)/ }),
    ).toHaveLength(2);
    await expect(canvas.getByText(/^2 tasks, 2 languages/)).toBeInTheDocument();
    await expect(canvas.getByText("Default rate card: Standard 2026")).toBeInTheDocument();
  },
};

/** go-svc is too busy to search tasks: the box says so instead of showing an empty list. */
export const TaskSearchFailed: Story = {
  parameters: {
    ...CostEstimate.parameters,
    msw: { handlers: createReportsMswHandlers({ tasksBusy: true }) },
  },
  play: async ({ canvas }) => {
    // Searching and looking up the chosen tasks are two requests: wait for both to fail.
    await expect(
      await canvas.findAllByRole("button", { name: "Remove Unknown task" }),
    ).toHaveLength(2);
    await expect(await canvas.findByText("Couldn't load tasks.")).toBeInTheDocument();
    // The button can be reached from the box, and gives focus back to it.
    const box = canvas.getByRole("combobox", { name: "Tasks" });
    await userEvent.click(box);
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Try again" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(box).toHaveFocus();
    await expect(await canvas.findByText("Couldn't load tasks.")).toBeInTheDocument();
  },
};

export const ManageRates: Story = {
  parameters: CostEstimate.parameters,
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage rates" }));
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByRole("dialog", { name: "Manage rates" })).toBeInTheDocument();
    await waitFor(() =>
      expect(body.getAllByRole("textbox", { name: "Rate (USD)" })).toHaveLength(2),
    );
  },
};

export const Budgets: Story = {
  parameters: {
    nextjs: { appDirectory: true, navigation: { pathname, query: { tab: "budgets" } } },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Forecast over")).toBeInTheDocument();
  },
};

export const SetABudget: Story = {
  parameters: Budgets.parameters,
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText("Forecast over");
    await userEvent.click(canvas.getByRole("button", { name: "Set a budget" }));
    const body = within(canvasElement.ownerDocument.body);
    const project = await body.findByRole("button", { name: /^Project: Choose a project/ });
    await waitFor(() => expect(project).toBeEnabled());
    await userEvent.click(project);
    await userEvent.click(await body.findByRole("option", { name: /^Web app/ }));
    await expect(body.getByRole("textbox", { name: "Budget (USD)" })).toHaveValue("20000");
  },
};

export const Quote: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: { pathname, query: { tab: "estimate", tasks: "job_release,job_billing" } },
    },
  },
  play: async ({ canvas, canvasElement }) => {
    const create = await canvas.findByRole("button", { name: "Create quote" });
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.type(
      await body.findByRole("textbox", { name: "Client" }),
      "Northwind Industries Holdings (Asia Pacific) Pty Ltd",
    );
    await expect(
      body.getByText("8,270 units have no rate and are not in the total."),
    ).toBeInTheDocument();
    await expect(body.getByRole("button", { name: "Print or save as PDF" })).toBeEnabled();
  },
};

/** Opened by its button, or by the link in each email, which ends in `#report-emails`. */
export const EmailSchedule: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname,
        query: { tab: "words", project: "project_web", language: "de-DE" },
      },
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Email this report" }));
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", { name: "Get this report by email" });
    // The open report already comes by email, so its schedule is filled in.
    await expect(await within(dialog).findByRole("combobox", { name: "Day" })).toHaveTextContent(
      "Friday",
    );
    await expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);
  },
};

export const Member: Story = {
  parameters: { msw: { handlers: reportsMemberMswHandlers } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("radio", { name: "Time" })).toBeChecked();
    await expect(canvas.getAllByRole("radio").map((radio) => radio.textContent)).toEqual([
      "Time",
      "Contributors",
    ]);
    // Members get one group of reports, so no groups to switch between and nothing about money.
    await expect(canvas.queryAllByRole("tab")).toHaveLength(0);
  },
};

export const Loading: Story = {
  parameters: { msw: { handlers: reportsLoadingMswHandlers } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(
      0,
    );
  },
};

export const ActivityFailed: Story = {
  parameters: { msw: { handlers: reportsActivityErrorMswHandlers } },
  play: async ({ canvas }) => {
    await waitFor(
      async () => expect((await canvas.findAllByText("Try again")).length).toBeGreaterThan(0),
      { timeout: 15_000 },
    );
  },
};
