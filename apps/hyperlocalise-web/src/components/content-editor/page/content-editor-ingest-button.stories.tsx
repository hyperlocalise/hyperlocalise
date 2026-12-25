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
import { expect, userEvent, within } from "storybook/test";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";

import { ContentEditorIngestButton } from "./content-editor-ingest-button";

const meta = {
  title: "CAT/Ingest Button",
  component: ContentEditorIngestButton,
  parameters: { layout: "centered", nextjs: { appDirectory: true } },
  args: {
    organizationSlug: "acme",
    projectId: "project_website",
    canManageAutomations: true,
    queryKey: ["ingest-button-story"],
    invalidateKeys: [],
    icon: <IntegrationLogo src="/images/braze-logo.svg" className="size-4" />,
    fetchCandidates: async () => [
      { automationId: "a1", name: "Braze campaigns, weekly", runInProgress: false },
      {
        automationId: "a2",
        name: "Northwind Industries Holdings: lifecycle and win-back emails for Europe, the Middle East and Africa",
        runInProgress: false,
      },
      { automationId: "a3", name: "Braze content blocks", runInProgress: true },
    ],
  },
} satisfies Meta<typeof ContentEditorIngestButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChooseAutomation: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Ingest" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    const submit = dialog.getByRole("button", { name: "Ingest" });
    await expect(submit).toBeDisabled();
    await expect(dialog.getByRole("radio", { name: "Braze content blocks" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.click(dialog.getByRole("radio", { name: "Braze campaigns, weekly" }));
    await expect(submit).toBeEnabled();
  },
};
