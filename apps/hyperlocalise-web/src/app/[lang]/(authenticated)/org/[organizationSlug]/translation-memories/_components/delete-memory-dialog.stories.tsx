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
import { expect, fn, screen, waitFor } from "storybook/test";

import { DeleteMemoryDialog } from "./delete-memory-dialog";

const PROJECTS_PATH = "*/translation-memories/:memoryId/projects";

function projectsHandler(names: readonly string[]) {
  return http.get(PROJECTS_PATH, () =>
    HttpResponse.json({
      projects: names.map((projectName, index) => ({
        projectId: `project-${index}`,
        projectName,
        priority: index,
        writable: false,
        role: "reference",
        autoPromote: false,
        matchPenalty: 0,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })),
    }),
  );
}

const meta = {
  title: "App/TranslationMemories/DeleteMemoryDialog",
  component: DeleteMemoryDialog,
  parameters: { msw: { handlers: [projectsHandler(["Product website", "Help Center"])] } },
  args: {
    organizationSlug: "acme",
    memory: { id: "11111111-1111-4111-8111-111111111111", name: "Product UI", entryCount: 3480 },
    onDeleted: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof DeleteMemoryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ userEvent }) => {
    await screen.findByText("Help Center");
    const confirm = screen.getByRole("button", { name: "Delete memory" });
    await expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox"), "Product UI");
    await waitFor(() => expect(confirm).toBeEnabled());
  },
};

export const NoProjects: Story = {
  parameters: { msw: { handlers: [projectsHandler([])] } },
};

export const ManyProjects: Story = {
  parameters: {
    msw: {
      handlers: [projectsHandler(Array.from({ length: 40 }, (_, index) => `Website ${index + 1}`))],
    },
  },
};

export const ProjectsFailed: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(PROJECTS_PATH, () =>
          HttpResponse.json({ error: "internal_error", message: "Try again." }, { status: 500 }),
        ),
      ],
    },
  },
};
