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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { UseTranslationAsSourceDialog } from "./use-translation-as-source-dialog";

const API = "*/api/orgs/:slug/projects/:projectId/files/translation-source";
const SOURCE_PATH = "content/product/checkout/release-notes-2026-Q4-final.docx";

const destinations = [
  {
    id: "project_en",
    name: "Product website (English source)",
    icon: null,
    sourceLocale: "en-US",
    keepsApprovedOnSourceChange: false,
  },
  {
    id: "project_fr",
    name: "Lifecycle emails",
    icon: null,
    sourceLocale: "fr-FR",
    keepsApprovedOnSourceChange: true,
  },
];

const nothingThere = http.get(`${API}/destination-file`, () =>
  HttpResponse.json({ destinationFile: { state: "empty", path: SOURCE_PATH, addedAt: null } }),
);
const lists = [
  http.get(`${API}/destinations`, () => HttpResponse.json({ destinations })),
  http.get(`${API}/sent`, () =>
    HttpResponse.json({
      sends: [
        {
          sourcePath: SOURCE_PATH,
          destinationProjectId: "project_en",
          destinationProjectName: "Product website (English source)",
          locale: "en-US",
          sentAt: "2026-11-10T13:56:58.674Z",
          changedSinceSent: true,
        },
      ],
    }),
  ),
];

const meta = {
  title: "App/Projects/Files/Use translation as source",
  component: UseTranslationAsSourceDialog,
  parameters: { msw: { handlers: [...lists, nothingThere] } },
  args: {
    open: true,
    onOpenChange: fn(),
    organizationSlug: "acme",
    projectId: "project_zh",
    sourcePath: SOURCE_PATH,
  },
} satisfies Meta<typeof UseTranslationAsSourceDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Shows which translation goes where, and when the file was sent there before. */
export const SentBefore: Story = {
  play: async () => {
    await expect(await screen.findByText("Last sent")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
  },
};

/** Another project brings its own source language, and says what happens to approved work. */
export const AnotherProject: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: /^Project:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Lifecycle emails/ }));
    await expect(await screen.findByText(/stay approved/)).toBeInTheDocument();
  },
};

/** What the project has at that path is named before it is replaced. */
export const ReplacesAFile: Story = {
  parameters: {
    msw: {
      handlers: [
        ...lists,
        http.get(`${API}/destination-file`, () =>
          HttpResponse.json({
            destinationFile: {
              state: "other",
              path: SOURCE_PATH,
              addedAt: "2026-11-03T09:30:00.000Z",
              versionId: "version_1",
              addedBy: "Mei Chen",
              sentFrom: null,
            },
          }),
        ),
      ],
    },
  },
  play: async () => {
    await expect(await screen.findByText(/uploaded by Mei Chen/)).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Send and replace" })).toBeEnabled();
  },
};

/** The strings that still need an approved translation are listed. */
export const NotApproved: Story = {
  parameters: {
    msw: {
      handlers: [
        ...lists,
        nothingThere,
        http.post(API, () =>
          HttpResponse.json(
            {
              error: "translations_not_approved",
              message: "Some strings have no approved translation in this language yet.",
              details: {
                missingCount: 23,
                totalCount: 40,
                missingStrings: [
                  { key: "1", sourceText: "季度报告" },
                  { key: "2", sourceText: "联系我们" },
                  { key: "3", sourceText: "请在结账前检查您的订单" },
                ],
              },
            },
            { status: 409 },
          ),
        ),
      ],
    },
  },
  play: async () => {
    const send = await screen.findByRole("button", { name: "Send" });
    await waitFor(() => expect(send).toBeEnabled());
    await userEvent.click(send);
    await expect(await screen.findByRole("alert")).toHaveTextContent("23 of 40 strings");
  },
};
