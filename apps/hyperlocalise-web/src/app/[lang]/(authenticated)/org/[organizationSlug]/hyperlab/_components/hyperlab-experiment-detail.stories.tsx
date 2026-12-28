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
import { expect, screen, waitFor, within } from "storybook/test";

import {
  hyperlabAbExperiment,
  hyperlabAssignmentsFixture,
  hyperlabCheckoutAssignment,
  hyperlabOrganizationSlug,
  hyperlabToggleExperiment,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import type { HyperlabAssignment } from "@/packages/hyperlab/editing-flags/flag";
import { hyperlabPopulatedMswHandlers } from "./hyperlab-msw-handlers";
import { HyperlabExperimentDetail } from "./hyperlab-experiment-detail";

const meta = {
  title: "App/Hyperlab/Experiment Detail",
  component: HyperlabExperimentDetail,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
    },
    msw: {
      handlers: hyperlabPopulatedMswHandlers,
    },
  },
  args: {
    organizationSlug: hyperlabOrganizationSlug,
    experimentId: hyperlabAbExperiment.id,
    canWrite: true,
  },
} satisfies Meta<typeof HyperlabExperimentDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AbTest: Story = {
  parameters: {
    // Each card saves on its own, and this story leaves three of them unsaved.
    oneSolidButton: false,
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${hyperlabOrganizationSlug}/hyperlab/experiments/${hyperlabAbExperiment.id}`,
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Japan checkout headline" }),
    ).toBeInTheDocument();
    await expect(canvas.getAllByText("new-headline").length).toBeGreaterThan(0);
    await expect(await canvas.findByText("japan-checkout-cta")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Add version" })).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Add flag" }).length).toBeGreaterThan(0);
    await userEvent.click(canvas.getByRole("tab", { name: "Audience and traffic" }));
    await expect(await canvas.findByText("Name and schedule")).toBeInTheDocument();
    await expect(canvas.getByText("Who sees it, and how many")).toBeInTheDocument();
    await expect(canvas.getByText("How traffic is split")).toBeInTheDocument();
    await expect(canvas.getByDisplayValue("Japan checkout headline")).toBeInTheDocument();
    await expect(await canvas.findByText("Visitors in Japan")).toBeInTheDocument();
  },
};

export const Toggle: Story = {
  args: {
    experimentId: hyperlabToggleExperiment.id,
  },
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${hyperlabOrganizationSlug}/hyperlab/experiments/${hyperlabToggleExperiment.id}`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "France homepage banner" }),
    ).toBeInTheDocument();
    await expect(canvas.getAllByText("Draft").length).toBeGreaterThan(0);
    await expect(canvas.queryByText("How traffic is split")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Add version" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  },
};

/** Keeps the flags of the versions, so that a change is still there after the page reads them again. */
function savingHandlers() {
  let assignments = [...hyperlabAssignmentsFixture];
  const base = "*/v1/orgs/:organizationSlug/hyperlab/assignments";
  return [
    http.get(base, () => HttpResponse.json({ assignments })),
    http.post(base, async ({ request }) => {
      const body = (await request.json()) as Partial<HyperlabAssignment>;
      const assignment = {
        ...hyperlabCheckoutAssignment,
        ...body,
        id: `new-${assignments.length}`,
      };
      assignments = [...assignments, assignment];
      return HttpResponse.json({ assignment }, { status: 201 });
    }),
    http.put(`${base}/:assignmentId`, async ({ params, request }) => {
      const change = (await request.json()) as Partial<HyperlabAssignment>;
      assignments = assignments.map((item) =>
        item.id === params.assignmentId ? { ...item, ...change } : item,
      );
      return HttpResponse.json({ assignment: assignments[0] });
    }),
    http.delete(`${base}/:assignmentId`, ({ params }) => {
      assignments = assignments.filter((item) => item.id !== params.assignmentId);
      return new HttpResponse(null, { status: 204 });
    }),
    ...hyperlabPopulatedMswHandlers,
  ];
}

/** Save changes says that the flag was saved. */
export const FlagChangeSaved: Story = {
  parameters: { ...AbTest.parameters, msw: { handlers: savingHandlers() } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      (await canvas.findAllByRole("checkbox", { name: /on for this version$/ }))[0]!,
    );
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    const saved = await canvas.findByText("Saved");
    await waitFor(() => expect(saved).toBeVisible());
  },
};

/** A removed flag keeps its place, with the way back. */
export const FlagRemoved: Story = {
  parameters: { ...AbTest.parameters, msw: { handlers: savingHandlers() } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole("button", { name: "Remove" }))[0]!);
    const removed = await canvas.findByText("Removed");
    await waitFor(() => expect(removed).toBeVisible());
    await expect(canvas.getByRole("button", { name: "Undo" })).toBeEnabled();
  },
};

/** Undo brings the flag back with its value. */
export const FlagBroughtBack: Story = {
  parameters: { ...AbTest.parameters, msw: { handlers: savingHandlers() } },
  play: async (context) => {
    await FlagRemoved.play?.(context);
    await context.userEvent.click(context.canvas.getByRole("button", { name: "Undo" }));
    await expect(await context.canvas.findByText("Restored")).toBeInTheDocument();
    await expect(
      (await context.canvas.findAllByRole("checkbox", { name: /on for this version$/ }))[0],
    ).toBeChecked();
  },
};

/** The bar says why, and the change stays on the page as not saved. */
export const FlagChangeNotSaved: Story = {
  parameters: {
    ...AbTest.parameters,
    msw: {
      handlers: [
        http.put("*/v1/orgs/:organizationSlug/hyperlab/assignments/:assignmentId", () =>
          HttpResponse.json({ error: "internal_error" }, { status: 500 }),
        ),
        ...hyperlabPopulatedMswHandlers,
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      (await canvas.findAllByRole("checkbox", { name: /on for this version$/ }))[0]!,
    );
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't save your changes");
    await expect(canvas.getByText("Not saved")).toBeInTheDocument();
  },
};

export const DeleteExperiment: Story = {
  args: Toggle.args,
  parameters: Toggle.parameters,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Delete" }));
    const dialog = within(
      await screen.findByRole("alertdialog", { name: "Delete France homepage banner?" }),
    );
    await expect(dialog.getByRole("button", { name: "Delete experiment" })).toBeEnabled();
  },
};

export const RemoveVersion: Story = {
  parameters: AbTest.parameters,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole("button", { name: "Remove version" }))[0]!);
    const dialog = within(await screen.findByRole("alertdialog", { name: /^Remove .+\?$/ }));
    await expect(dialog.getByRole("button", { name: "Remove version" })).toBeEnabled();
  },
};

export const AddVersion: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Add version" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Add a version" }));
    await userEvent.type(dialog.getByRole("textbox"), "short-headline");
    await expect(dialog.getByRole("button", { name: "Add version" })).toBeEnabled();
  },
};

export const RenameVersion: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole("button", { name: "Rename" }))[0]!);
    await expect(await screen.findByRole("dialog", { name: "Rename version" })).toBeInTheDocument();
  },
};

export const TestVisitor: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post("*/experiments/:experimentId/test-visitor", () =>
          HttpResponse.json({
            result: {
              delivery: "running",
              outcome: "matched",
              variant: { id: "variant_1", key: "new-headline" },
              pack: null,
              flags: [{ key: "japan-checkout-cta", value: { label: "Buy now" }, answeredBy: null }],
            },
          }),
        ),
        ...hyperlabPopulatedMswHandlers,
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Test visitor" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Visitor ID" }), "visitor-1042");
    await userEvent.type(dialog.getByRole("textbox", { name: "App language" }), "ja-JP");
    await userEvent.click(dialog.getByRole("button", { name: "Check" }));
    await expect(await dialog.findByTestId("visitor-result")).toBeInTheDocument();
  },
};
