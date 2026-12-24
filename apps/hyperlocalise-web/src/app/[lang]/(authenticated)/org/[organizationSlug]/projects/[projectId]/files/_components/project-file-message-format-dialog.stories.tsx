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
import { expect, screen, waitFor } from "storybook/test";

import { ProjectFileMessageFormatDialog } from "./project-file-message-format-dialog";

const PATH = "/api/orgs/acme/projects/project_1/files/message-format";
const SAVED = {
  messageFormat: "auto",
  placeholderPatterns: [] as string[],
  usesProjectPlaceholderPatterns: true,
  projectPlaceholderPatterns: [] as string[],
};

const saved = (settings: Partial<typeof SAVED>) => ({
  msw: { handlers: [http.get(PATH, () => HttpResponse.json({ ...SAVED, ...settings }))] },
});

const meta = {
  title: "App/Files/Placeholder format",
  component: ProjectFileMessageFormatDialog,
  parameters: { layout: "fullscreen", ...saved({}) },
  args: {
    open: true,
    onOpenChange: () => undefined,
    organizationSlug: "acme",
    projectId: "project_1",
    sourcePath: "locales/en.json",
  },
} satisfies Meta<typeof ProjectFileMessageFormatDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoProjectPatterns: Story = {};
export const ProjectPatterns: Story = {
  parameters: saved({
    messageFormat: "icu",
    placeholderPatterns: [":\\w+"],
    projectPlaceholderPatterns: [":\\w+"],
  }),
};
/** 20 patterns, the longest that are allowed. Save stays in view. */
export const WorstCase: Story = {
  parameters: saved({
    messageFormat: "i18next",
    usesProjectPlaceholderPatterns: false,
    placeholderPatterns: Array.from(
      { length: 20 },
      (_, index) => `\\[\\[${"customer_account_reference_".repeat(6)}${index}\\]\\]`,
    ),
  }),
  play: async () => {
    const save = await screen.findByRole("button", { name: "Save" });
    await waitFor(() => expect(save).toBeEnabled());
    await waitFor(() =>
      expect(save.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    );
  },
};
export const NotLoaded: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(PATH, () =>
          HttpResponse.json(
            { error: "source_file_not_found", message: "The file is no longer in the project." },
            { status: 404 },
          ),
        ),
      ],
    },
  },
};
