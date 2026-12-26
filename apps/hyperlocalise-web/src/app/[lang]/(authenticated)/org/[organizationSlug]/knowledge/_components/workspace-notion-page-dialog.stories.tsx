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

import { WorkspaceNotionPageDialog } from "./workspace-notion-page-dialog";
import { storyGuidelineDocument } from "./guideline-story-fixtures";

const pages = [
  { id: "tone", title: "Tone of voice", icon: "🗣️" },
  { id: "terms", title: "Words we avoid", icon: null },
  { id: "legal", title: "Legal wording for product pages in Germany, Austria and Switzerland" },
  { id: "untitled", title: "" },
].map((page, index) => ({
  url: `https://www.notion.so/${page.id}`,
  lastEditedAt: new Date(Date.now() - (index + 1) * 7_200_000).toISOString(),
  ...page,
}));

const pagesHandler = http.get("*/pipes/notion/pages", ({ request }) => {
  const query = new URL(request.url).searchParams.get("query")?.toLowerCase() ?? "";
  return HttpResponse.json({
    pages: pages.filter(({ title }) => title.toLowerCase().includes(query)),
    nextCursor: null,
  });
});

const meta = {
  title: "Guidelines/Add Notion pages",
  component: WorkspaceNotionPageDialog,
  parameters: { layout: "centered", nextjs: { appDirectory: true } },
  args: {
    open: true,
    organizationSlug: "acme",
    locales: [],
    isGlobal: true,
    onOpenChange: fn(),
    onLinked: fn(),
  },
} satisfies Meta<typeof WorkspaceNotionPageDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChoosePages: Story = { parameters: { msw: { handlers: [pagesHandler] } } };

export const Subpages: Story = {
  parameters: {
    msw: {
      handlers: [
        pagesHandler,
        http.post("*/guidelines/documents/links", () =>
          HttpResponse.json(
            {
              guidelineDocument: storyGuidelineDocument({ title: "Tone of voice" }),
              subpages: [
                { id: "ads", title: "Tone in ads", url: "https://www.notion.so/ads" },
                { id: "support", title: "Tone in support", url: "https://www.notion.so/support" },
              ],
            },
            { status: 201 },
          ),
        ),
      ],
    },
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("checkbox", { name: /Tone of voice/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1 page" }));
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Tone in ads" })).toBeVisible(),
    );
  },
};

export const AlreadyAdded: Story = {
  parameters: {
    msw: {
      handlers: [
        pagesHandler,
        http.post("*/guidelines/documents/links", () =>
          HttpResponse.json(
            {
              error: "guideline_source_already_linked",
              message: "This page is already a guideline",
              details: { documentId: "doc-1", title: "Our tone" },
            },
            { status: 409 },
          ),
        ),
      ],
    },
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("checkbox", { name: /Tone of voice/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1 page" }));
    // The dialog may still be fading in.
    await waitFor(() => expect(screen.getByRole("link", { name: "Our tone" })).toBeVisible());
  },
};

export const NotConnected: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/pipes/notion/pages", () =>
          HttpResponse.json(
            { error: "pipes_not_connected", message: "Connect Notion first" },
            { status: 409 },
          ),
        ),
      ],
    },
  },
};
