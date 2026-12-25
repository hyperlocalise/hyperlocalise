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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { WorkspaceLanguageGroupsDialog } from "./workspace-language-groups-dialog";
import type { WorkWhatSources } from "./work-what-sources";
import type { LanguageGroup } from "@/packages/workflows/choosing-work/work-options";

/** Sources that hold these groups and answer at once. The fixture of the tests needs Vitest. */
const sourcesWith = (groups: LanguageGroup[]): WorkWhatSources => ({
  preview: async () => ({
    counts: { files: 0, languages: 0, strings: 0, words: 0 },
    languages: [],
    files: [],
  }),
  listGroups: async () => groups,
  createGroup: async (_organization, body) => ({ id: body.name, ...body }),
  updateGroup: async (_organization, id, body) => ({ id, name: "", locales: [], ...body }),
  deleteGroup: async () => undefined,
  listFiles: async () => ({ files: [], complete: true }),
});

const groups = [
  { id: "group-1", name: "Tier 1", locales: ["fr-FR", "de-DE", "ja-JP"] },
  {
    id: "group-2",
    name: "Markets that open in the second half of next year, without the Nordics",
    locales: ["pt-BR", "es-419", "it-IT", "ko-KR", "zh-Hant-TW", "ar-SA", "hi-IN", "vi-VN"],
  },
];

const meta = {
  title: "App/Automations/Visual Workflow/Language Groups Dialog",
  component: WorkspaceLanguageGroupsDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    organizationSlug: "acme",
    sources: sourcesWith(groups),
  },
  decorators: [
    function Queries(Story) {
      const [queryClient] = useState(() => new QueryClient());
      return (
        <QueryClientProvider client={queryClient}>
          <Story />
        </QueryClientProvider>
      );
    },
  ],
} satisfies Meta<typeof WorkspaceLanguageGroupsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** What is missing shows under its field once people try to create a group. */
export const Incomplete: Story = {
  args: { sources: sourcesWith([]) },
  play: async () => {
    const form = await screen.findByRole("region", { name: "New group" });
    await userEvent.click(within(form).getByRole("button", { name: "Create group" }));
    await waitFor(() => expect(within(form).getByText("Name the group.")).toBeVisible());
    await expect(within(form).getByText("Add at least one language.")).toBeVisible();
  },
};
