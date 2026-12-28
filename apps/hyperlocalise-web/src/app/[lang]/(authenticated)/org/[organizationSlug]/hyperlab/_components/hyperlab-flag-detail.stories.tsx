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
  hyperlabCheckoutFlag,
  hyperlabFlagUsage,
  hyperlabNoUsage,
  hyperlabOrganizationSlug,
  hyperlabThemeFlag,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import { hyperlabPopulatedMswHandlers } from "./hyperlab-msw-handlers";
import { HyperlabFlagDetail } from "./hyperlab-flag-detail";

const meta = {
  title: "App/Hyperlab/Flag Detail",
  component: HyperlabFlagDetail,
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true },
    msw: {
      handlers: hyperlabPopulatedMswHandlers,
    },
  },
  args: {
    organizationSlug: hyperlabOrganizationSlug,
    flagId: hyperlabCheckoutFlag.id,
    canWrite: true,
  },
} satisfies Meta<typeof HyperlabFlagDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const UsedInATest: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${hyperlabOrganizationSlug}/hyperlab/flags/${hyperlabCheckoutFlag.id}`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "japan-checkout-cta" }),
    ).toBeInTheDocument();
    await expect(canvas.getByDisplayValue("Japan checkout button")).toBeInTheDocument();
    await expect(canvas.getByText("Variant assignments")).toBeInTheDocument();
    await expect(
      await canvas.findByRole("link", { name: /Japan checkout headline/ }),
    ).toBeInTheDocument();
  },
};

export const AlwaysOn: Story = {
  args: {
    flagId: hyperlabThemeFlag.id,
  },
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${hyperlabOrganizationSlug}/hyperlab/flags/${hyperlabThemeFlag.id}`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "homepage-theme" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("textbox", { name: "JSON value" })).toBeInTheDocument();
    await expect(canvas.getByText("Valid JSON")).toBeInTheDocument();
  },
};

export const DeleteAlwaysOn: Story = {
  args: AlwaysOn.args,
  parameters: AlwaysOn.parameters,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Delete flag" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: /^Delete .+\?$/ }));
    await expect(dialog.getByRole("button", { name: "Delete flag" })).toBeEnabled();
  },
};

export const RemoveFromVersion: Story = {
  parameters: UsedInATest.parameters,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole("button", { name: /^Remove from / }))[0]!);
    const dialog = within(await screen.findByRole("alertdialog", { name: /^Remove .+\?$/ }));
    await expect(dialog.getByRole("button", { name: "Remove flag" })).toBeEnabled();
  },
};

function removingHandlers() {
  let usage = hyperlabFlagUsage;
  return [
    http.get(`*/v1/orgs/:organizationSlug/hyperlab/flags/${hyperlabCheckoutFlag.id}`, () =>
      HttpResponse.json({
        flag: hyperlabCheckoutFlag,
        config: { flagId: hyperlabCheckoutFlag.id, value: null },
        usage,
      }),
    ),
    http.delete("*/v1/orgs/:organizationSlug/hyperlab/assignments/:assignmentId", () => {
      usage = hyperlabNoUsage;
      return new HttpResponse(null, { status: 204 });
    }),
    ...hyperlabPopulatedMswHandlers,
  ];
}

/** The version stays for a moment and says so, then the list is empty. */
export const RemovedFromVersion: Story = {
  parameters: { ...UsedInATest.parameters, msw: { handlers: removingHandlers() } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole("button", { name: /^Remove from / }))[0]!);
    const dialog = within(await screen.findByRole("alertdialog", { name: /^Remove .+\?$/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Remove flag" }));
    const removed = await canvas.findByText("Removed");
    await waitFor(() => expect(removed).toBeVisible());
    await expect(canvas.queryByRole("button", { name: /^Remove from / })).not.toBeInTheDocument();
  },
};

export const EditValue: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole("button", { name: /^Edit/ }))[0]!);
    const dialog = within(await screen.findByRole("dialog"));
    const value = dialog.getByRole("textbox", { name: "JSON value" });
    await userEvent.clear(value);
    await userEvent.type(value, "{{");
    await waitFor(() => expect(value).toBeInvalid());
  },
};

export const AddToVariant: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Add to a variant" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Add" }));
    await expect(dialog.getAllByText("Choose an experiment")).toHaveLength(2);
    await userEvent.click(dialog.getByRole("button", { name: /^Experiment/ }));
    await expect(await screen.findByRole("listbox", { name: "Experiment" })).toBeInTheDocument();
  },
};
