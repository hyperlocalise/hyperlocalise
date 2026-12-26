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

import type {
  MemoryAttachmentRole,
  ProjectMemoryAttachment,
} from "@/lib/go-svc/go-svc-client.types";

import { ProjectTranslationMemoriesPanel } from "./project-translation-memories-panel";

const attachments: ProjectMemoryAttachment[] = [
  {
    memoryId: "tm_working",
    memoryName: "Checkout working TM",
    source: "native",
    status: "active",
    priority: 0,
    writable: true,
    role: "working",
    autoPromote: true,
    pendingPromotionCount: null,
    matchPenalty: 0,
  },
  {
    memoryId: "tm_master",
    memoryName: "Brand master TM",
    source: "native",
    status: "active",
    priority: 1,
    writable: false,
    role: "master",
    autoPromote: true,
    pendingPromotionCount: 12,
    matchPenalty: 0,
  },
  {
    memoryId: "tm_reference",
    memoryName: "Legal reference",
    source: "native",
    status: "active",
    priority: 2,
    writable: false,
    role: "reference",
    autoPromote: true,
    pendingPromotionCount: null,
    matchPenalty: 10,
  },
  {
    memoryId: "tm_crowdin",
    memoryName: "Crowdin product TM",
    source: "external_tms",
    status: "active",
    priority: 3,
    writable: false,
    role: "reference",
    autoPromote: true,
    pendingPromotionCount: null,
    matchPenalty: 0,
  },
];

/** go-svc answers that keep the attachments in memory, so changes and promotion stick. */
function memoryHandlers(initial: ProjectMemoryAttachment[]) {
  let rows = initial.map((row) => ({ ...row }));
  return [
    http.get("*/v1/orgs/:organizationSlug/projects/:projectId/translation-memories", () =>
      HttpResponse.json({ attachments: rows }),
    ),
    http.get("*/v1/orgs/:organizationSlug/translation-memories/:memoryId/projects", () =>
      HttpResponse.json({
        projects: [
          { projectId: "project_1", projectName: "Checkout" },
          { projectId: "project_2", projectName: "Marketing site" },
        ].map((project, priority) => ({
          ...project,
          priority,
          writable: false,
          role: "master",
          autoPromote: true,
          sourceLocale: "en-US",
          targetLocales: ["fr-FR"],
        })),
      }),
    ),
    http.post(
      "*/v1/orgs/:organizationSlug/translation-memories/:memoryId/projects",
      async ({ params, request }) => {
        const body = (await request.json()) as {
          role?: MemoryAttachmentRole;
          autoPromote?: boolean;
          matchPenalty?: number;
        };
        rows = rows.map((row) => {
          if (row.memoryId !== params.memoryId) return row;
          const role = body.role ?? row.role;
          return {
            ...row,
            role,
            writable: role === "working",
            matchPenalty: body.matchPenalty ?? row.matchPenalty,
            autoPromote: body.autoPromote ?? (role === "master" ? true : row.autoPromote),
            pendingPromotionCount: role === "master" ? (row.pendingPromotionCount ?? 0) : null,
          };
        });
        return HttpResponse.json({ project: rows.find((row) => row.memoryId === params.memoryId) });
      },
    ),
    http.post(
      "*/v1/orgs/:organizationSlug/translation-memories/:memoryId/entries/promote-from-project",
      ({ params }) => {
        const promoted =
          rows.find((row) => row.memoryId === params.memoryId)?.pendingPromotionCount ?? 0;
        rows = rows.map((row) =>
          row.memoryId === params.memoryId ? { ...row, pendingPromotionCount: 0 } : row,
        );
        return HttpResponse.json({ promoted, skipped: 0, reason: null });
      },
    ),
  ];
}

const meta = {
  title: "App/Project settings/Translation memories",
  component: ProjectTranslationMemoriesPanel,
  args: { organizationSlug: "acme", projectId: "project_1", canManage: true },
  parameters: { layout: "padded" },
} satisfies Meta<typeof ProjectTranslationMemoriesPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Roles: Story = {
  parameters: { msw: { handlers: memoryHandlers(attachments) } },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("Brand master TM")).toBeVisible());
    await waitFor(() => expect(canvas.getByText("12 approved translations waiting")).toBeVisible());
    await waitFor(() => expect(canvas.getByText("Connected TMS")).toBeVisible());
  },
};

export const MatchPenalty: Story = {
  parameters: { msw: { handlers: memoryHandlers(attachments) } },
  play: async ({ canvas }) => {
    // A memory in a connected TMS has no penalty to set.
    await waitFor(async () =>
      expect(await canvas.findAllByRole("combobox", { name: "Match penalty" })).toHaveLength(3),
    );
    const master = canvas.getAllByRole("combobox", { name: "Match penalty" })[1]!;
    await expect(master).toHaveTextContent("No penalty");
    await userEvent.click(master);
    await userEvent.click(await screen.findByRole("option", { name: /^5% penalty/ }));
    await waitFor(() =>
      expect(canvas.getAllByRole("combobox", { name: "Match penalty" })[1]).toHaveTextContent(
        "5% penalty",
      ),
    );
    await expect(canvas.getByText("Brand master TM").parentElement).toHaveTextContent("Saved");
  },
};

export const PromoteNow: Story = {
  parameters: { msw: { handlers: memoryHandlers(attachments) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Promote now" }));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() =>
      expect(within(dialog).getByText(/1 other project uses this memory/)).toBeVisible(),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Promote now" }));
    await expect(await canvas.findByText("Promoted 12 entries")).toBeInTheDocument();
    await waitFor(async () => expect(await canvas.findByText("Up to date")).toBeVisible());
  },
};

export const NoWorkingMemory: Story = {
  parameters: {
    msw: {
      handlers: memoryHandlers(attachments.filter((row) => row.role !== "working")),
    },
  },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText(/No memory is set to Working/)).toBeVisible(),
    );
  },
};

export const ReadOnly: Story = {
  args: { canManage: false },
  parameters: { msw: { handlers: memoryHandlers(attachments) } },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("Brand master TM")).toBeVisible());
    await expect(canvas.queryByRole("button", { name: "Promote now" })).toBeNull();
  },
};
