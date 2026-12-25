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

import { AppShellSessionProvider } from "@/components/app-shell/store/app-shell-session-context";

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
    http.post(`${PATH}/access-grants`, async ({ request }) => {
      const body = (await request.json()) as Pick<ProjectGrant, "role" | "locales"> & {
        teamId?: string;
      };
      const { principal } = initial.find((grant) =>
        body.teamId ? grant.principal.kind === "team" : grant.principal.kind === "user",
      )!;
      const grant = { ...initial[0]!, ...body, principal, id: "grant_restored" };
      grants = [grant, ...grants];
      return HttpResponse.json({ grant }, { status: 201 });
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

/** A removed row stays with Undo, which gives the same role and languages back. */
export const AccessRemoved: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async ({ canvas, userEvent }) => {
    const rowOf = async () =>
      (await canvas.findByText("Nordic linguists")).closest<HTMLElement>("li")!;
    const remove = async () =>
      userEvent.click(within(await rowOf()).getByRole("button", { name: "Remove" }));
    await remove();
    await userEvent.click(
      await within(await rowOf()).findByRole("button", { name: "Undo removing Nordic linguists" }),
    );
    await expect(await canvas.findByText("Restored")).toBeInTheDocument();
    await remove();
    await expect(await within(await rowOf()).findByText("Removed")).toBeInTheDocument();
    await expect(within(await rowOf()).getAllByRole("button")).toHaveLength(1);
  },
};

/** Nobody can give themselves access again, so this one asks. */
export const OwnAccess: Story = {
  parameters: {
    msw: {
      handlers: [
        http.delete(`${PATH}/access-grants/:grantId`, () =>
          HttpResponse.json({ message: "The project is being moved." }, { status: 409 }),
        ),
        ...handlers(),
      ],
    },
  },
  decorators: [
    (Story) => (
      <AppShellSessionProvider
        canDeleteQueries={false}
        currentUser={{ avatarUrl: null, email: "ines@example.com", name: "Inês" }}
      >
        <Story />
      </AppShellSessionProvider>
    ),
  ],
  play: async ({ canvas, userEvent }) => {
    const name: HTMLElement = await canvas.findByText(/Vasconcelos/);
    const row = name.closest<HTMLElement>("li")!;
    await userEvent.click(within(row).getByRole("button", { name: "Remove" }));
    const dialog = within(
      await screen.findByRole("alertdialog", { name: "Remove your own access?" }),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Remove my access" }));
    await expect(await dialog.findByText(/^Couldn't remove access/)).toBeInTheDocument();
  },
};
