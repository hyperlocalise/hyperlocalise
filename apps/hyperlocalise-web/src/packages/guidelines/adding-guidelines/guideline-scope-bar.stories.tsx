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
import { useState } from "react";
import { expect, screen } from "storybook/test";

import { GuidelineScopeBar } from "./guideline-scope-bar";
import { GuidelineUploadStore } from "./guideline-upload-store";

const projects = [
  { id: "app", name: "Mobile app" },
  { id: "site", name: "Marketing site" },
];

function Example({ projectId, showError }: { projectId?: string; showError?: boolean }) {
  const [store] = useState(() => {
    const created = new GuidelineUploadStore(projectId);
    if (showError) {
      created.setScope("selected");
      created.validateScope();
    }
    return created;
  });
  return (
    <GuidelineScopeBar
      store={store}
      localeSuggestions={["fr-CA"]}
      projects={projects}
      loadingProjects={false}
    />
  );
}

const meta = {
  title: "Packages/Guidelines/Adding guidelines/Scope",
  component: Example,
  parameters: { layout: "padded" },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Not assigned/ }));
    await userEvent.click(await screen.findByRole("radio", { name: /All projects/ }));
    await expect(await canvas.findByRole("button", { name: /All projects/ })).toBeInTheDocument();
  },
};

export const ProjectChosen: Story = { args: { projectId: "app" } };

export const ProjectMissing: Story = { args: { showError: true } };
