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
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { ProjectFileSegmentationDialog } from "./project-file-segmentation-dialog";

const PATH = "/api/orgs/acme/projects/project_1/files/segmentation";

type Saved = {
  enabled: boolean;
  template: "default" | "html" | "markdown" | "custom";
  customSrxXml: string | null;
  supportsSegmentation: boolean;
};

const SAVED: Saved = {
  enabled: false,
  template: "default",
  customSrxXml: null,
  supportsSegmentation: true,
};

const saved = (settings: Partial<Saved>) => ({
  msw: {
    handlers: [
      http.get(PATH, () => HttpResponse.json({ segmentation: { ...SAVED, ...settings } })),
      http.patch(PATH, () => HttpResponse.json({ ok: true })),
    ],
  },
});

const meta = {
  title: "App/Files/Segmentation",
  component: ProjectFileSegmentationDialog,
  parameters: { layout: "fullscreen", ...saved({}) },
  args: {
    open: true,
    onOpenChange: () => undefined,
    organizationSlug: "acme",
    projectId: "project_1",
    sourcePath: "help/en.json",
  },
} satisfies Meta<typeof ProjectFileSegmentationDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {
  play: async () => {
    const split = await screen.findByRole("combobox", { name: "Split strings" });
    await expect(split).toHaveTextContent("Off");
    await userEvent.click(split);
    await userEvent.click(await screen.findByRole("option", { name: /^By sentence/ }));
    await expect(screen.getByRole("group", { name: "Split strings" })).toHaveTextContent(
      "Built-in rules for general prose.",
    );
  },
};
export const Markdown: Story = { parameters: saved({ enabled: true, template: "markdown" }) };
/** The rules get a wider dialog, and Save stays in view while they scroll. */
export const CustomRules: Story = {
  parameters: saved({ enabled: true, template: "custom" }),
  play: async () => {
    await expect(await screen.findByRole("combobox", { name: "Split strings" })).toHaveTextContent(
      "Custom rules",
    );
    const save = screen.getByRole("button", { name: "Save" });
    await waitFor(() =>
      expect(save.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    );
  },
};
export const CustomRulesNotReadable: Story = {
  parameters: saved({ enabled: true, template: "custom", customSrxXml: "<srx" }),
};
export const NotSupported: Story = { parameters: saved({ supportsSegmentation: false }) };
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
export const NotSaved: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(PATH, () => HttpResponse.json({ segmentation: { ...SAVED, enabled: true } })),
        http.patch(PATH, () =>
          HttpResponse.json(
            { error: "forbidden", message: "Only managers can change this file's settings." },
            { status: 403 },
          ),
        ),
      ],
    },
  },
  play: async () => {
    const save = await screen.findByRole("button", { name: "Save" });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't save the segmentation settingsOnly managers can change this file's settings.",
    );
  },
};
