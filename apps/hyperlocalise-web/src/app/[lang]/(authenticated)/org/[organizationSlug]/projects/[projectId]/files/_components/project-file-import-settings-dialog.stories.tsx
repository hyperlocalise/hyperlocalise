"use client";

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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import type { RepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";

import { ProjectFileImportSettingsDialog } from "./project-file-import-settings-dialog";

const PATH = "/api/orgs/acme/projects/project_1/files/import-settings";

let sent: unknown = null;

const saved = (importSettings: Partial<RepositorySourceFileImportSettings>, status = 200) => ({
  msw: {
    handlers: [
      http.get(PATH, () => HttpResponse.json({ importSettings })),
      http.patch(PATH, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(status === 200 ? { ok: true } : { error: "failed" }, { status });
      }),
    ],
  },
});

const meta = {
  title: "App/Files/Import filters",
  component: ProjectFileImportSettingsDialog,
  parameters: { layout: "fullscreen", ...saved({}) },
  beforeEach: () => {
    sent = null;
  },
  args: {
    open: true,
    onOpenChange: () => undefined,
    organizationSlug: "acme",
    projectId: "project_1",
    sourcePath: "locales/en.json",
  },
} satisfies Meta<typeof ProjectFileImportSettingsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const save = () => userEvent.click(screen.getByRole("button", { name: "Save" }));

export const Json: Story = {
  play: async () => {
    const keys = await screen.findByRole("textbox", { name: "Import only" });
    // A new line stays while people type the next one.
    await userEvent.type(keys, "messages.*{Enter}*.text");
    await expect(keys).toHaveValue("messages.*\n*.text");
    await save();
    await waitFor(() =>
      expect(sent).toMatchObject({
        importSettings: { json: { keyPaths: ["messages.*", "*.text"] } },
      }),
    );
  },
};

export const Html: Story = {
  args: { sourcePath: "emails/welcome.html" },
  parameters: saved({
    html: {
      excludedElements: ["nav"],
      excludedAttributes: [],
      metaNames: ["preheader"],
      icuSubfilter: true,
    },
  }),
  play: async () => {
    const tags = await screen.findByRole("textbox", { name: "Skip tags" });
    await userEvent.type(tags, "{Enter}<h1>");
    await save();
    await expect(await screen.findByText(/“<h1>” is not a name/)).toBeInTheDocument();
    await expect(screen.getByText("Check Skip tags.")).toBeInTheDocument();
    await expect(sent).toBeNull();
  },
};

export const Excel: Story = {
  args: { sourcePath: "strings/app.xlsx" },
  parameters: saved({ excel: { columns: { source: 2, targets: { "fr-FR": 3 } } } }),
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    const source = await dialog.findByRole("textbox", { name: "Source column" });
    await expect(source).toHaveValue("C");
    await userEvent.type(dialog.getByRole("textbox", { name: "Key column" }), "a");
    await userEvent.click(dialog.getByRole("button", { name: "Target columns: Add language" }));
    await userEvent.click(await screen.findByRole("option", { name: /de-DE/ }));
    await save();
    await expect(
      await dialog.findByText("Enter a column from A to IV for German (Germany)."),
    ).toBeInTheDocument();
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Column for German (Germany)" }),
      "aa",
    );
    await save();
    await waitFor(() =>
      expect(sent).toMatchObject({
        importSettings: {
          excel: { columns: { identifier: 0, source: 2, targets: { "fr-FR": 3, "de-DE": 26 } } },
        },
      }),
    );
  },
};

export const LongTexts: Story = {
  args: { sourcePath: "strings/app.xlsx" },
  parameters: saved({
    excel: {
      firstLineContainsHeader: false,
      columns: {
        identifier: 0,
        source: 255,
        targets: {
          "zh-Hant-HK": 27,
          "sr-Latn-BA": 100,
          "es-419": 3,
          "ar-EG": 4,
          haw: 5,
          "pt-BR": 6,
        },
      },
    },
  }),
};

export const ManyKeys: Story = {
  parameters: saved({
    json: {
      keyPaths: Array.from({ length: 14 }, (_, index) => `screens.${index}.**`),
      excludeKeyPaths: [
        "applications.customer-portal.regulatory.medical-devices.instructions-for-use.internal.**",
      ],
      contextFields: ["description"],
      characterLimitFields: ["maxLength"],
      htmlSubfilter: true,
      icuSubfilter: true,
    },
  }),
};

export const NotSaved: Story = {
  parameters: saved({}, 500),
  play: async () => {
    await screen.findByRole("textbox", { name: "Import only" });
    await save();
    await expect(await screen.findByText("Couldn't save the import filters")).toBeInTheDocument();
  },
};

export const NotSupported: Story = { args: { sourcePath: "locales/en.po" } };

export const NotLoaded: Story = {
  parameters: {
    msw: {
      handlers: [http.get(PATH, () => HttpResponse.json({ error: "failed" }, { status: 500 }))],
    },
  },
};
