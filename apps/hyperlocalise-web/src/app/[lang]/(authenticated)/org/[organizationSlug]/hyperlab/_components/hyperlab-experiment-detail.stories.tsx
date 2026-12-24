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
import { expect, screen, within } from "storybook/test";

import {
  hyperlabAbExperiment,
  hyperlabOrganizationSlug,
  hyperlabToggleExperiment,
} from "./hyperlab.fixture";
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

/** Each flag says under its own row that its change was not saved. */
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
    await userEvent.click((await canvas.findAllByRole("switch"))[0]!);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't save the change");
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
