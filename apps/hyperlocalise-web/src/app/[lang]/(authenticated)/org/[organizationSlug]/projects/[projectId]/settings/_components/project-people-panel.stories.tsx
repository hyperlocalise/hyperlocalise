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
import { expect, screen, within } from "storybook/test";

import type { ProjectGrant } from "@/lib/go-svc/go-svc-project-grant-api";

import { ProjectPeoplePanel } from "./project-people-panel";

const PATH = "*/v1/orgs/acme/projects/project_1";

const initial: ProjectGrant[] = [
  {
    id: "grant_team",
    principal: { kind: "team", teamId: "team_2", teamName: "Nordic linguists" },
    role: "translator",
    locales: ["sv-SE", "da-DK"],
    createdAt: "2026-12-01T09:00:00Z",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "grant_ines",
    principal: {
      kind: "user",
      workosUserId: "user_4",
      email: "ines@example.com",
      firstName: "Inês",
      lastName: "Vasconcelos de Albuquerque e Meneses",
    },
    role: "reviewer",
    locales: ["pt-PT"],
    createdAt: "2026-12-01T09:00:00Z",
    updatedAt: "2026-12-01T09:00:00Z",
  },
];

/** go-svc answers that keep the grants in memory, so changes stick. */
function handlers() {
  let grants = [...initial];
  let owningTeamLocales: string[] = ["fr-FR"];
  return [
    http.get(`${PATH}/access-grants`, () =>
      HttpResponse.json({
        grants,
        owningTeam: { id: "team_1", name: "Core translators", slug: "core" },
        owningTeamLocales,
        targetLocales: ["fr-FR", "sv-SE", "da-DK", "pt-PT"],
      }),
    ),
    http.get(`${PATH}/access-people`, () => HttpResponse.json({ people: [] })),
    http.get("*/v1/orgs/acme/teams", () =>
      HttpResponse.json({ teams: [{ id: "team_3", name: "Agency reviewers", isVendor: false }] }),
    ),
    http.get("*/v1/orgs/acme/teams/member-directory", () => HttpResponse.json({ members: [] })),
    http.put(`${PATH}/owning-team-locales`, async ({ request }) => {
      owningTeamLocales = ((await request.json()) as { locales: string[] }).locales;
      return HttpResponse.json({ owningTeamLocales });
    }),
    http.patch(`${PATH}/access-grants/:grantId`, async ({ params, request }) => {
      const body = (await request.json()) as Partial<ProjectGrant>;
      grants = grants.map((grant) => (grant.id === params.grantId ? { ...grant, ...body } : grant));
      return HttpResponse.json({ grant: grants.find((grant) => grant.id === params.grantId) });
    }),
    http.delete(`${PATH}/access-grants/:grantId`, ({ params }) => {
      grants = grants.filter((grant) => grant.id !== params.grantId);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

const meta = {
  title: "App/Project settings/People",
  component: ProjectPeoplePanel,
  args: { organizationSlug: "acme", projectId: "project_1" },
  parameters: { layout: "padded" },
} satisfies Meta<typeof ProjectPeoplePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  parameters: { msw: { handlers: handlers() } },
};

/** The row that changed says so itself. */
export const AccessChanged: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async ({ canvas, userEvent }) => {
    const row = (await canvas.findByText("Nordic linguists")).closest("li")!;
    await userEvent.click(within(row).getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await expect(await within(row).findByText("Saved")).toBeInTheDocument();
  },
};

/** A removed row stays a moment, without its buttons, so the list doesn't jump. */
export const AccessRemoved: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async ({ canvas, userEvent }) => {
    const row = (await canvas.findByText("Nordic linguists")).closest("li")!;
    await userEvent.click(within(row).getByRole("button", { name: "Remove" }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Remove" }),
    );
    await expect(await within(row).findByText("Removed")).toBeInTheDocument();
    await expect(within(row).queryByRole("button")).not.toBeInTheDocument();
  },
};
