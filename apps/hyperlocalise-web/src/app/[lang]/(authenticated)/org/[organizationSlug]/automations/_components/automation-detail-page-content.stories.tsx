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
import { http, HttpResponse } from "msw";
import { expect, waitFor, within } from "storybook/test";

import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";

import {
  automationRunsFixture,
  createIntercomAutomationRecord,
  intercomAutomationRunsFixture,
} from "./automation-editor.fixture";
import { createAutomationSummary } from "./automations.fixture";
import { AutomationDetailPageContent } from "./automation-detail-page-content";
import { createAutomationDetailMswHandlers } from "./automation-msw-handlers";
import { intercomApiArticlesFixture, intercomSupportHelpCenter } from "./intercom-api.fixture";

const githubAutomation = createAutomationSummary();
const scheduledAutomation = createAutomationSummary({
  id: "33333333-3333-4333-8333-333333333333",
  name: "Weekly translation sync",
  triggerConfig: {
    mode: "scheduled",
    schedule: {
      cadence: "weekly",
      hourUtc: 9,
      dayOfWeek: 1,
      timezone: "UTC",
    },
  },
});
const manualAutomation = createAutomationSummary({
  id: "44444444-4444-4444-8444-444444444444",
  name: "Manual release checklist",
  triggerConfig: { mode: "manual" },
});

const meta = {
  title: "App/Automations/Detail",
  component: AutomationDetailPageContent,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${githubAutomation.id}`,
        query: {},
      },
    },
  },
  args: {
    organizationSlug: "acme",
    automationId: githubAutomation.id,
  },
  decorators: [
    (Story) => (
      <AppShellStoreProvider defaultNavigationGroups={[]}>
        <Story />
      </AppShellStoreProvider>
    ),
  ],
} satisfies Meta<typeof AutomationDetailPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const GithubTriggerHidesRun: Story = {
  parameters: {
    msw: {
      handlers: createAutomationDetailMswHandlers(githubAutomation),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${githubAutomation.id}`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByDisplayValue("Validate localisation on push"),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Run now" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "More actions" })).toBeEnabled();
    await expect(canvas.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Model:/ })).toBeInTheDocument();
  },
};

export const DeleteConfirmsRemoval: Story = {
  parameters: {
    msw: {
      handlers: createAutomationDetailMswHandlers(githubAutomation),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${githubAutomation.id}`,
      },
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "More actions" }));
    await userEvent.click(body.getByRole("menuitem", { name: "Delete" }));
    const dialog = body.getByRole("alertdialog", { name: "Delete Validate localisation on push?" });
    await expect(dialog).toBeInTheDocument();
    await expect(
      within(dialog).getByText(
        "It stops running at once, and its run history goes with it. Work it already did stays.",
      ),
    ).toBeInTheDocument();
    await expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeEnabled();
    await expect(within(dialog).getByRole("button", { name: "Delete automation" })).toBeEnabled();
  },
};

export const ScheduledTriggerShowsRun: Story = {
  args: {
    automationId: scheduledAutomation.id,
  },
  parameters: {
    msw: {
      handlers: createAutomationDetailMswHandlers(scheduledAutomation),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${scheduledAutomation.id}`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByDisplayValue("Weekly translation sync")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Run now" })).toBeEnabled();
    await expect(canvas.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  },
};

export const ManualTriggerShowsRun: Story = {
  args: {
    automationId: manualAutomation.id,
  },
  parameters: {
    msw: {
      handlers: createAutomationDetailMswHandlers(manualAutomation),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${manualAutomation.id}`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByDisplayValue("Manual release checklist")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Run now" })).toBeEnabled();
    await expect(canvas.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  },
};

export const SaveBarAfterFormChange: Story = {
  args: {
    automationId: scheduledAutomation.id,
  },
  parameters: {
    msw: {
      handlers: createAutomationDetailMswHandlers(scheduledAutomation),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${scheduledAutomation.id}`,
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const nameInput = await canvas.findByDisplayValue("Weekly translation sync");
    await expect(canvas.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Nightly translation sync");
    await expect(canvas.getByRole("button", { name: "Save changes" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "More actions" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "Run now" })).toBeInTheDocument();
  },
};

/** Run now starts a run. A line under the buttons follows it, and See run opens its details. */
export const RunFollowed: Story = {
  args: {
    automationId: scheduledAutomation.id,
  },
  parameters: {
    msw: {
      handlers: (() => {
        let asked = 0;
        const run = {
          ...automationRunsFixture[0]!,
          id: "run_new",
          automationId: scheduledAutomation.id,
          triggerSource: "manual" as const,
        };
        return [
          http.post("/api/orgs/:organizationSlug/automations/:automationId/runs", () => {
            asked = 1;
            return HttpResponse.json(
              { automationRun: { ...run, status: "queued" }, dispatch: {} },
              { status: 202 },
            );
          }),
          http.get("/api/orgs/:organizationSlug/automations/:automationId", () => {
            const recentRuns =
              asked === 0
                ? []
                : asked === 1
                  ? [{ ...run, status: "running", outputSummary: {}, completedAt: null }]
                  : [run];
            if (asked > 0) asked += 1;
            return HttpResponse.json({ automation: scheduledAutomation, recentRuns });
          }),
          ...createAutomationDetailMswHandlers(scheduledAutomation),
        ];
      })(),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${scheduledAutomation.id}`,
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Run now" }));
    await expect(await canvas.findByText("Running now")).toBeVisible();
    await expect(await canvas.findByText("Run finished", {}, { timeout: 6_000 })).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "See run" }));
    await expect(await canvas.findByRole("table", { name: /[Rr]un/ })).toBeVisible();
    // The run is open, so there is nothing left to lead to.
    await expect(canvas.queryByRole("button", { name: "See run" })).not.toBeInTheDocument();
  },
};

/** The Save button says that it saved. */
export const Saved: Story = {
  ...SaveBarAfterFormChange,
  play: async ({ canvas, userEvent }) => {
    const nameInput = await canvas.findByDisplayValue("Weekly translation sync");
    await userEvent.type(nameInput, " 2");
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
  },
};

/** The server refuses the run; the reason is under the buttons, and trying again clears it. */
export const RunNotStarted: Story = {
  args: {
    automationId: scheduledAutomation.id,
  },
  parameters: {
    msw: {
      handlers: [
        http.post("/api/orgs/:organizationSlug/automations/:automationId/runs", () =>
          HttpResponse.json(
            {
              error: "ai_credits_exhausted",
              message: "This workspace has no AI credits left. Add credits, then run it again.",
            },
            { status: 402 },
          ),
        ),
        ...createAutomationDetailMswHandlers(scheduledAutomation),
      ],
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${scheduledAutomation.id}`,
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Run now" }));
    const notice = await canvas.findByRole("alert");
    await expect(notice).toHaveTextContent("Couldn't queue a manual run");
    await expect(notice).toHaveTextContent("This workspace has no AI credits left.");
  },
};

/** Someone else saved first: the form shows their version, and Undo brings the edits back. */
export const SaveConflict: Story = {
  args: {
    automationId: scheduledAutomation.id,
  },
  parameters: {
    msw: {
      handlers: [
        http.patch("/api/orgs/:organizationSlug/automations/:automationId", () =>
          HttpResponse.json({ error: "version_conflict" }, { status: 409 }),
        ),
        ...createAutomationDetailMswHandlers(scheduledAutomation),
      ],
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${scheduledAutomation.id}`,
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const nameInput = await canvas.findByDisplayValue("Weekly translation sync");
    await userEvent.type(nameInput, " 2");
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    const notice = await canvas.findByRole("alert");
    await expect(notice).toHaveTextContent("Couldn't save the automation");
    await expect(within(notice).getByRole("button", { name: "Undo" })).toBeEnabled();
  },
};

export const SavePendingDisablesDelete: Story = {
  args: {
    automationId: scheduledAutomation.id,
  },
  parameters: {
    msw: {
      handlers: createAutomationDetailMswHandlers(scheduledAutomation, {
        patchDelay: "infinite",
      }),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${scheduledAutomation.id}`,
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const nameInput = await canvas.findByDisplayValue("Weekly translation sync");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Nightly translation sync");
    await expect(canvas.getByRole("button", { name: "More actions" })).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await expect(canvas.getByRole("button", { name: /Saving/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(canvas.getByRole("button", { name: "More actions" })).toBeDisabled();
  },
};

const intercomAutomation = createIntercomAutomationRecord();
const publishedIntercomArticles = intercomApiArticlesFixture.filter(
  (article) => article.state === "published",
);

export const IntercomWeeklyImport: Story = {
  args: {
    automationId: intercomAutomation.id,
  },
  parameters: {
    msw: {
      handlers: createAutomationDetailMswHandlers(intercomAutomation, {
        recentRuns: intercomAutomationRunsFixture.filter(
          (run) => run.inputSnapshot.operation !== "push_approved",
        ),
        intercomPush: {
          eligibleLocaleCount: 0,
          mappedArticleCount: publishedIntercomArticles.length,
          pushRunInProgress: false,
        },
      }),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${intercomAutomation.id}`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByDisplayValue("Translate Intercom Help Center articles"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByText(intercomSupportHelpCenter.displayName),
    ).toBeInTheDocument();
    await expect(canvas.queryByText(/^Locales:/)).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Run now" })).toBeEnabled();
    await expect(
      canvas.queryByRole("button", { name: "Push to Intercom" }),
    ).not.toBeInTheDocument();
  },
};

export const DeletePendingDisablesSave: Story = {
  args: {
    automationId: scheduledAutomation.id,
  },
  parameters: {
    msw: {
      handlers: createAutomationDetailMswHandlers(scheduledAutomation, {
        deleteDelay: "infinite",
      }),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/automations/${scheduledAutomation.id}`,
      },
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const nameInput = await canvas.findByDisplayValue("Weekly translation sync");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Nightly translation sync");
    await expect(canvas.getByRole("button", { name: "Save changes" })).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
    await userEvent.click(body.getByRole("menuitem", { name: "Delete" }));
    const dialog = body.getByRole("alertdialog", { name: "Delete Weekly translation sync?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete automation" }));
    await expect(within(dialog).getByRole("button", { name: "Delete automation" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(canvas.getByRole("button", { name: "Save changes", hidden: true })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "More actions", hidden: true })).toBeDisabled();
  },
};
