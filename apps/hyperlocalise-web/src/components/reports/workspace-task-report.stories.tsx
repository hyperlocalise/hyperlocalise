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
import { expect, userEvent, within } from "storybook/test";

import { reportsOrganizationSlug } from "./reports.fixture";
import { reportsMemberMswHandlers, reportsMswHandlers } from "./reports-msw-handlers";
import { WorkspaceTaskReport } from "@/components/reports/workspace-task-report";

const meta = {
  title: "App/Reports/Task report",
  component: WorkspaceTaskReport,
  parameters: {
    nextjs: { appDirectory: true },
    msw: { handlers: reportsMswHandlers },
  },
  args: { organizationSlug: reportsOrganizationSlug, jobId: "job_release" },
} satisfies Meta<typeof WorkspaceTaskReport>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithCosts: Story = {
  play: async ({ canvas }) => {
    const table = await canvas.findByRole("table", { name: "Task match analysis" });
    await expect(within(table).getAllByText("3,605").length).toBeGreaterThan(0);
    await expect(canvas.getByText("Work started")).toBeInTheDocument();
  },
};

export const SetPricing: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Set pricing for the Review step" }),
    );
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByText("Pricing for the Review step")).toBeInTheDocument();
  },
};

export const EditTime: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Edit time logged on Oct 20, 2026" }),
    );
    const body = within(canvasElement.ownerDocument.body);
    const time = await body.findByRole("textbox", { name: "Time" });
    await expect(time).toHaveValue("2h 30m");
    await userEvent.clear(time);
    await userEvent.type(time, "soon");
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await expect(
      await body.findByText("Enter a time up to 24 hours, such as 1h 30m or 45m."),
    ).toBeInTheDocument();
  },
};

export const DeleteTime: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Edit time logged on Oct 20, 2026" }),
    );
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole("button", { name: "Delete entry" }));
    await expect(
      await body.findByRole("alertdialog", { name: "Delete 2h 30m on Oct 20, 2026?" }),
    ).toBeInTheDocument();
  },
};

export const LogTime: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Log time" }));
    const body = within(canvasElement.ownerDocument.body);
    const time = await body.findByRole("textbox", { name: "Time" });
    await userEvent.clear(time);
    await userEvent.type(time, "90");
    await expect(await body.findByText("1 h 30 m")).toBeInTheDocument();
  },
};

export const Member: Story = {
  parameters: { msw: { handlers: reportsMemberMswHandlers } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Only your own entries are listed.")).toBeInTheDocument();
    await expect(canvas.queryByText("Task pricing")).not.toBeInTheDocument();
  },
};

export const DownloadFailed: Story = {
  parameters: {
    msw: {
      handlers: [
        // Other formats fall through to the usual handlers.
        http.get("*/reports/tasks/:jobId/report", ({ request }) =>
          new URL(request.url).searchParams.get("format") === "csv"
            ? HttpResponse.json(
                {
                  error: "report_timed_out",
                  message: "The request took too long. Try again, or choose fewer days.",
                },
                { status: 503 },
              )
            : undefined,
        ),
        ...reportsMswHandlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Download CSV" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't download this");
  },
};
