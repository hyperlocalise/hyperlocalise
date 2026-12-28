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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import {
  AppShellStoryFrame,
  buildAppShellStoryProjectNavigationGroups,
} from "@/components/app-shell/app-shell.stories.fixture";
import { autumnMswHandlers } from "@/components/billing/autumn-msw-handlers";
import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";
import {
  qaOrganizationSlug,
  qaWebsiteProjectId,
} from "@/packages/qa/reviewing-findings/qa-findings.fixture";
import { DISABLED_WORKSPACE_FEATURE_FLAGS } from "@/lib/flags/workos-flag-entities";
import {
  createQaMswHandlers,
  createQaProjectStalledMswHandlers,
  qaDemoMswHandlers,
  qaWorstCaseMswHandlers,
  qaProjectCleanMswHandlers,
  qaProjectErrorMswHandlers,
  qaProjectFailedMswHandlers,
  qaProjectFindingsErrorMswHandlers,
  qaProjectFinishingMswHandlers,
  qaProjectHistoryMswHandlers,
  qaProjectLoadingMswHandlers,
  qaProjectLockedMswHandlers,
  qaProjectMqmMswHandlers,
  qaProjectMswHandlers,
  qaProjectNotScannedMswHandlers,
  qaProjectPartialMswHandlers,
  qaProjectRunErrorMswHandlers,
  qaProjectRunningMswHandlers,
  qaProjectStalledMswHandlers,
  qaProjectSettingsErrorMswHandlers,
  qaProjectUnsupportedMswHandlers,
} from "@/components/qa/qa-msw-handlers";

import { QaProjectPageContent } from "./qa-project-page-content";

const meta = {
  title: "App/QA/Project",
  component: QaProjectPageContent,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${qaOrganizationSlug}/projects/${qaWebsiteProjectId}/qa`,
      },
    },
    msw: {
      handlers: qaProjectMswHandlers,
    },
  },
  args: {
    organizationSlug: qaOrganizationSlug,
    projectId: qaWebsiteProjectId,
    canPromoteFindings: true,
    canSendToIssueTracker: true,
  },
  decorators: [
    (Story) => (
      <AppShellStoreProvider
        defaultNavigationGroups={[]}
        workspaceFeatureFlags={{ ...DISABLED_WORKSPACE_FEATURE_FLAGS, knowledge: true }}
      >
        <Story />
      </AppShellStoreProvider>
    ),
  ],
} satisfies Meta<typeof QaProjectPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Translation QA" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Run QA check" })).toBeEnabled();
    await expect(await canvas.findByText(/run a scan to verify fixes/)).toBeInTheDocument();
    const overview = within(canvas.getByRole("region", { name: "QA overview" }));
    await waitFor(async () =>
      expect(await overview.findByText("From the selected scan")).toBeInTheDocument(),
    );
    await expect(await overview.findByText("2 languages have findings")).toBeInTheDocument();
    await expect(await overview.findByText("Scans daily")).toBeInTheDocument();
    await expect(await overview.findByText("128")).toBeInTheDocument();
    const breakdown = within(canvas.getByRole("complementary", { name: "Breakdown of findings" }));
    for (const section of ["Severity", "Check", "Language"]) {
      await expect(await breakdown.findByRole("region", { name: section })).toBeInTheDocument();
    }
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    // No filters are on, so there is nothing to clear.
    await expect(canvas.queryByRole("button", { name: "Clear all" })).not.toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Open" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(await canvas.findByRole("combobox", { name: "Scan" })).toHaveTextContent(
      /^Scan: /,
    );
    await expect(await canvas.findByText("Showing 4 of 4 findings")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /Create queries/ })).not.toBeInTheDocument();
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
  },
};

export const Clean: Story = {
  parameters: {
    msw: {
      handlers: qaProjectCleanMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("No issues found")).toBeInTheDocument();
    await expect(await canvas.findByText("64")).toBeInTheDocument();
    await expect(canvas.queryByText("dashboard.reviews.pending")).not.toBeInTheDocument();
  },
};

export const Running: Story = {
  parameters: {
    msw: {
      handlers: qaProjectRunningMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Running…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(
      await canvas.findByText(
        "Checking translations… Results will refresh when the scan finishes.",
      ),
    ).toBeInTheDocument();
    await expect(await canvas.findByText(/^Started/)).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Stop scan" })).toBeEnabled();
  },
};

export const Stalled: Story = {
  parameters: {
    msw: {
      handlers: qaProjectStalledMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("This scan isn’t making progress")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Running…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    await userEvent.click(canvas.getByRole("button", { name: "Stop scan" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Stop this scan?" }));
    await userEvent.click(dialog.getByRole("button", { name: "Stop scan" }));

    await expect(
      await canvas.findByRole("heading", { name: "QA scan stopped" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Run scan again" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "Run QA check" })).toBeEnabled();
  },
};

export const Failed: Story = {
  parameters: {
    msw: {
      handlers: qaProjectFailedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "QA scan failed" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText("The scan stopped while checking translations."),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Retry scan" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "View last completed scan" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "Run QA check" })).toBeEnabled();
    await expect(canvas.getByText("A member")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "View last completed scan" }));
    await expect(await canvas.findByText(/not the latest one/)).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "View latest scan" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "Run QA check" })).toBeEnabled();
  },
};

export const NotScanned: Story = {
  parameters: {
    msw: {
      handlers: qaProjectNotScannedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Not checked yet. Run a scan to review translation quality."),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Run QA check" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Run first scan" })).toBeEnabled();
    await expect(canvas.queryByRole("combobox", { name: "Scan" })).not.toBeInTheDocument();
  },
};

export const Unsupported: Story = {
  parameters: {
    msw: {
      handlers: qaProjectUnsupportedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await waitFor(
      () =>
        expect(
          canvas.getByText(
            "QA reports run on native projects. Provider jobs are not scanned here.",
          ),
        ).toBeInTheDocument(),
      { timeout: 15_000 },
    );
    await expect(canvas.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("combobox", { name: "Scan" })).not.toBeInTheDocument();
  },
};

export const LoadError: Story = {
  parameters: {
    msw: {
      handlers: qaProjectErrorMswHandlers,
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
      handlers: qaProjectFindingsErrorMswHandlers,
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
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: qaProjectLoadingMswHandlers,
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("heading", { name: "Translation QA" })).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(
      0,
    );
  },
};

export const PartialCoverage: Story = {
  parameters: {
    msw: {
      handlers: qaProjectPartialMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(
        "Some checks were unavailable: de-DE: Spelling. A clean result does not cover these checks.",
      ),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByText(
        "This older scan used a limited set of checks. Run a new scan for full coverage.",
      ),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("No issues found")).toBeInTheDocument();
  },
};

export const History: Story = {
  parameters: {
    msw: {
      handlers: qaProjectHistoryMswHandlers,
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    const overview = within(canvas.getByRole("region", { name: "QA overview" }));
    await expect(overview.getByText("+1 vs previous scan")).toBeInTheDocument();
    await expect(overview.getByText("+3 vs previous scan")).toBeInTheDocument();
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("combobox", { name: "Scan" }));
    const options = await body.findAllByRole("option");
    await expect(options[0]).toHaveTextContent(/Latest$/);
    await userEvent.click(options[1]!);
    await expect(await canvas.findByText(/not the latest one/)).toBeInTheDocument();
    // The banner shows before the older scan's findings load.
    await expect(await canvas.findByText("billing.invoice.empty")).toBeInTheDocument();
    await expect(canvas.queryByText("dashboard.reviews.pending")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "View latest scan" }));
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await expect(canvas.queryByText(/not the latest one/)).not.toBeInTheDocument();
  },
};

export const Settings: Story = {
  // This story saves settings, so it needs its own copy.
  parameters: { msw: { handlers: createQaMswHandlers() } },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "QA settings" }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    await expect(dialog.getByRole("tab", { name: "Checks" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      dialog.getByText(/checks the translation against the project.s uploaded guidelines/),
    ).toBeInTheDocument();
    const guidelines = dialog.getByRole("combobox", { name: "Level for Guidelines" });
    await expect(guidelines).toHaveTextContent("Off");
    await expect(dialog.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await userEvent.click(dialog.getByRole("combobox", { name: "Level for Numbers" }));
    await userEvent.click(await screen.findByRole("option", { name: /^Warning/ }));
    await userEvent.click(guidelines);
    await userEvent.click(await screen.findByRole("option", { name: /^Blocking/ }));
    await expect(guidelines).toHaveTextContent("Blocking");
    await expect(dialog.getByText("2 unsaved changes")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(within(canvasElement.ownerDocument.body).queryByRole("dialog")).toBeNull(),
    );
  },
};

export const SettingsMustFix: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("button", { name: "QA settings" }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    const level = await dialog.findByRole("combobox", { name: "Level for Placeholder mismatch" });
    await expect(level).toHaveTextContent("Blocking");
    await userEvent.click(level);
    await userEvent.click(await screen.findByRole("option", { name: /^Must fix/ }));
    await expect(level).toHaveTextContent("Must fix");
    await expect(dialog.getByRole("group", { name: "Levels" })).toHaveTextContent("2 Must fix");
    // One language can have a level of its own.
    const row = within(dialog.getByRole("group", { name: "Placeholder mismatch" }));
    await userEvent.click(row.getByRole("button", { name: "Per language" }));
    await userEvent.click(await screen.findByRole("combobox", { name: "Japanese (Japan)" }));
    await userEvent.click(await screen.findByRole("option", { name: /^Warning/ }));
    await expect(await screen.findByText("1 language differs")).toBeInTheDocument();
  },
};

export const SettingsCustomChecks: Story = {
  // This story saves settings, so it needs its own copy.
  parameters: { msw: { handlers: createQaMswHandlers() } },
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "QA settings" }));
    const dialog = within(await body.findByRole("dialog"));
    const add = async (name: string, text: string) => {
      await userEvent.click(dialog.getByRole("button", { name: "Add a custom check" }));
      await expect(dialog.getByRole("button", { name: "Add check" })).toBeDisabled();
      await userEvent.type(dialog.getByRole("textbox", { name: "Name" }), name);
      await userEvent.type(dialog.getByRole("textbox", { name: "Text" }), text);
    };
    await add("No competitor names", "Globex");
    await userEvent.click(dialog.getByRole("button", { name: "Add check" }));
    await expect(dialog.getByText("Must not contain “Globex”.")).toBeInTheDocument();
    await add("Keep the product name", "(");
    await userEvent.click(dialog.getByRole("combobox", { name: "Translation" }));
    await userEvent.click(await screen.findByRole("option", { name: "Must contain" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Regular expression" }));
    await expect(
      await dialog.findByText(/This is not a valid regular expression/),
    ).toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Regular expression" }));
    const text = dialog.getByRole("textbox", { name: "Text" });
    await userEvent.clear(text);
    await userEvent.type(text, "Acme Cloud");
    await userEvent.type(dialog.getByRole("textbox", { name: "Source contains" }), "Acme Cloud");
  },
};

export const SettingsScoreAndSchedule: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "QA settings" }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    await expect(dialog.getByRole("combobox", { name: "Scan" })).toHaveTextContent("Every day");
    await userEvent.click(dialog.getByRole("tab", { name: "Quality score" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Score each scan" }));
    await expect(await dialog.findByText(/score 98.6, which passes at 95/)).toBeInTheDocument();
    const threshold = dialog.getByRole("textbox", { name: "Pass threshold" });
    await userEvent.clear(threshold);
    await userEvent.type(threshold, "99.5");
    await expect(threshold).toHaveValue("99.5");
    await expect(dialog.getByText(/score 98.6, which fails at 99.5/)).toBeInTheDocument();
  },
};

export const SettingsDiscardOnCancel: Story = {
  play: async ({ canvas, canvasElement }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "QA settings" }));
    let dialog = within(await body.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("combobox", { name: "Scan" }));
    await userEvent.click(await screen.findByRole("option", { name: "When someone runs it" }));
    await expect(dialog.getByRole("combobox", { name: "Scan" })).toHaveTextContent(
      "When someone runs it",
    );
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    const question = within(await body.findByRole("alertdialog"));
    await userEvent.click(question.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await userEvent.click(canvas.getByRole("button", { name: "QA settings" }));
    dialog = within(await body.findByRole("dialog"));
    await expect(dialog.getByRole("combobox", { name: "Scan" })).toHaveTextContent("Every day");
  },
};

export const SettingsLocked: Story = {
  parameters: {
    msw: {
      handlers: qaProjectLockedMswHandlers,
    },
  },
  play: async ({ canvas, canvasElement }) => {
    // Open the dialog over a finished page: it dims and blocks only what is there when it opens.
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Run QA check" })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "QA settings" }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    // The settings stand there as plain values.
    await waitFor(() => expect(dialog.getAllByText("Scan")[0]).toBeVisible());
    await expect(dialog.queryByRole("combobox")).not.toBeInTheDocument();
    await expect(
      dialog.getByText("Ask an admin or localization manager to change these settings."),
    ).toBeInTheDocument();
    await expect(dialog.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  },
};

export const SettingsError: Story = {
  parameters: {
    msw: {
      handlers: qaProjectSettingsErrorMswHandlers,
    },
  },
  play: async ({ canvas, canvasElement }) => {
    // Open the dialog over a finished page: it dims and blocks only what is there when it opens.
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "QA settings" }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    await userEvent.click(dialog.getByRole("combobox", { name: "Scan" }));
    await userEvent.click(await screen.findByRole("option", { name: "Every day" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
    await expect(
      await dialog.findByText("Couldn't save the check settings. Try again."),
    ).toBeInTheDocument();
  },
};

export const RunScan: Story = {
  // This story starts a scan, so it needs its own copy.
  parameters: { msw: { handlers: createQaMswHandlers() } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Run QA check" })).toBeEnabled();
    await userEvent.click(await canvas.findByRole("button", { name: "Run QA check" }));
    await expect(await canvas.findByRole("button", { name: "Running…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(
      await canvas.findByText(
        "Checking translations… Results will refresh when the scan finishes.",
      ),
    ).toBeInTheDocument();
  },
};

export const StopError: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post("*/qa-reports/:runId/stop", () =>
          HttpResponse.json({ error: "internal_error", message: "Internal" }, { status: 500 }),
        ),
        // This story needs its own copy, because "Stalled" stops the shared scan.
        ...createQaProjectStalledMswHandlers(),
      ],
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Stop scan" }));
    const question = within(
      await within(canvasElement.ownerDocument.body).findByRole("alertdialog"),
    );
    await userEvent.click(question.getByRole("button", { name: "Stop scan" }));
    await expect(await canvas.findByText(/Couldn't stop the scan/)).toBeInTheDocument();
  },
};

export const RunError: Story = {
  parameters: {
    msw: {
      handlers: qaProjectRunErrorMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Run QA check" })).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: "Run QA check" }));
    await expect(await canvas.findByText("Couldn't start the QA scan")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  },
};

export const PromoteFindings: Story = {
  // This story changes findings, so it needs its own copy of them.
  parameters: { msw: { handlers: createQaMswHandlers() } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("dashboard.reviews.pending")).toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("checkbox", { name: "Select all open (3)" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Create queries (2)" }));
    // Each row names its new issue.
    await waitFor(() => expect(canvas.getByText("Query WEB-21")).toBeInTheDocument());
    await expect(await canvas.findByText("Query WEB-22")).toBeInTheDocument();
  },
};

/** MQM scoring: errors show their severity, points and type; reviewers mark and reclassify errors. */
export const MqmScoring: Story = {
  parameters: { msw: { handlers: qaProjectMqmMswHandlers } },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click((await canvas.findAllByRole("button", { name: /^Error / }))[0]!);
    const details = within(await canvas.findByRole("complementary", { name: "Finding details" }));
    await expect(details.getByText(/25 points/)).toBeInTheDocument();
    await expect(details.getByText(/Accuracy/)).toBeInTheDocument();
    await userEvent.click(details.getByRole("button", { name: "More actions for this finding" }));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: "Mark an error",
      }),
    );
    await expect(await details.findByText("Whole string")).toBeInTheDocument();
    await userEvent.click(details.getByRole("radio", { name: /Major/ }));
    await userEvent.type(details.getByLabelText("Comment"), "Wrong number of days");
    await userEvent.click(details.getByRole("button", { name: "Add error · −5 points" }));
    await expect(await canvas.findByText("Wrong number of days")).toBeInTheDocument();
  },
};

/** The details panel opens the project's settings at the check that made the finding. */
export const ChangeCheckSetting: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(
      (await canvas.findAllByRole("button", { name: / dashboard\.reviews\.pending$/ }))[0]!,
    );
    await userEvent.click(await canvas.findByRole("button", { name: "Change setting" }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole("dialog"));
    await expect(dialog.getByRole("tab", { name: "Checks" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(dialog.getAllByText(/findings? in this scan/).length).toBeGreaterThan(0);
  },
};

export const SearchFindings: Story = {
  play: async ({ canvas }) => {
    const search = await canvas.findByRole("searchbox", { name: "Search findings" });
    await expect(await canvas.findByText("checkout.pay_now")).toBeInTheDocument();
    await userEvent.type(search, "pay_now");
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("1 finding"));
    // Escape empties the field, which brings every finding back at once.
    await userEvent.keyboard("{Escape}");
    await expect(search).toHaveValue("");
    await waitFor(() => expect(canvas.getByRole("status")).not.toHaveTextContent("1 finding"));
  },
};

/** A scan that ends while the page is open shows its results without a reload. */
export const ScanFinishes: Story = {
  parameters: { msw: { handlers: qaProjectFinishingMswHandlers() } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/^Checking translations…/)).toBeInTheDocument();
    await expect(
      await canvas.findByText("dashboard.reviews.pending", undefined, { timeout: 15_000 }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Run QA check" })).toBeEnabled();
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
    nextjs: {
      appDirectory: true,
      navigation: { pathname: "/org/acme/projects/project_website/qa" },
    },
    msw: { handlers: [...autumnMswHandlers(), ...qaDemoMswHandlers] },
  },
  args: { organizationSlug: "acme", projectId: "project_website" },
  decorators: [
    (Story) => (
      <AppShellStoryFrame navigationGroups={buildAppShellStoryProjectNavigationGroups()}>
        <Story />
      </AppShellStoryFrame>
    ),
  ],
};
