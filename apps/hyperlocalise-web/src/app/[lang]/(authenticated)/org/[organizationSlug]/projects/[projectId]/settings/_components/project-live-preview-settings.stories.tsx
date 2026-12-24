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
import { expect } from "storybook/test";

import { ProjectLivePreviewSettings } from "./project-live-preview-settings";

const PATH = "*/v1/orgs/acme/projects/project_1/content-editor-behavior";

function handlers(livePreviewUrls: string[]) {
  let behavior = { livePreviewUrls, canManage: true };
  return [
    http.get(PATH, () => HttpResponse.json({ contentEditorBehavior: behavior })),
    http.patch(PATH, async ({ request }) => {
      behavior = { ...behavior, ...((await request.json()) as object) };
      return HttpResponse.json({ contentEditorBehavior: behavior });
    }),
  ];
}

const meta = {
  title: "App/Project settings/Live website previews",
  component: ProjectLivePreviewSettings,
  parameters: {
    layout: "fullscreen",
    msw: { handlers: handlers(["https://staging.example.com/{locale}", "http://localhost:3000"]) },
  },
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-4xl bg-background p-4">
        <Story />
      </div>
    ),
  ],
  args: { organizationSlug: "acme", projectId: "project_1", canManage: true },
} satisfies Meta<typeof ProjectLivePreviewSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Empty: Story = { parameters: { msw: { handlers: handlers([]) } } };

export const InvalidAddress: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "Staging websites" }),
      "\nstaging.example.com",
    );
    await expect(canvas.getByRole("alert")).toHaveTextContent("Line 3");
  },
};

export const ReadOnly: Story = { args: { canManage: false } };
