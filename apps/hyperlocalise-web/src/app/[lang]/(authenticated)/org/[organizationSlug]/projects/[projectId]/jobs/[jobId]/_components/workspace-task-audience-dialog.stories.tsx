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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { WorkspaceTaskAudienceDialog } from "./workspace-task-audience-dialog";

const person = (userId: string, displayName: string, email: string) => ({
  userId,
  workosUserId: `workos_${userId}`,
  email,
  firstName: null,
  lastName: null,
  displayName,
  avatarUrl: null,
  role: "translator",
  status: "active",
  isCurrentUser: false,
});

const lists = [
  http.get("*/v1/orgs/:organizationSlug/members", () =>
    HttpResponse.json({
      members: [
        person("user_ana", "Ana Ruiz", "ana@example.com"),
        person("user_ben", "Ben Okafor", "ben@example.com"),
        person(
          "user_aleksandra",
          "Aleksandra Wiśniewska-Kowalczyk",
          "aleksandra.wisniewska-kowalczyk@northwind-industries.example.com",
        ),
      ],
    }),
  ),
  http.get("*/v1/orgs/:organizationSlug/teams", () =>
    HttpResponse.json({
      teams: [
        { id: "team_fr", name: "French team" },
        { id: "team_de", name: "German team" },
      ],
    }),
  ),
];

const save = fn();
const saved = fn();

const meta = {
  title: "App/Project/Jobs/Who does this job",
  component: WorkspaceTaskAudienceDialog,
  parameters: {
    msw: {
      handlers: [
        ...lists,
        http.put("*/v1/orgs/:organizationSlug/jobs/:jobId/audience", async ({ request }) => {
          save(await request.json());
          return HttpResponse.json({ job: { id: "job_1" } });
        }),
      ],
    },
  },
  args: {
    open: true,
    onOpenChange: () => {},
    organizationSlug: "acme",
    jobId: "job_1",
    initial: { mode: "claim", audience: [] },
    queryKey: ["job", "acme"],
    onSaved: saved,
  },
} satisfies Meta<typeof WorkspaceTaskAudienceDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nobody is chosen yet, and Save says so. */
export const Empty: Story = {
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByText("Add at least one person or team.")).toBeInTheDocument();
  },
};

export const PickedAutomatically: Story = {
  args: {
    initial: {
      mode: "auto",
      strategy: "least_busy",
      claimWithinHours: 24,
      audience: [
        { kind: "user", id: "user_ana", roles: null },
        { kind: "team", id: "team_fr", roles: ["reviewer"] },
        { kind: "user", id: "user_aleksandra", roles: ["localization_manager", "reviewer"] },
        { kind: "user", id: "user_gone", roles: null },
      ],
    },
  },
  play: async () => {
    await expect(await screen.findByText("Aleksandra Wiśniewska-Kowalczyk")).toBeInTheDocument();
    await expect(screen.getByText("Someone who left the workspace")).toBeInTheDocument();
  },
};

/** Adds a team, narrows it to its reviewers, and saves. */
export const NarrowedToReviewers: Story = {
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(await dialog.findByRole("button", { name: /Add person or team/ }));
    await userEvent.click(await screen.findByRole("option", { name: /French team/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await dialog.findByRole("button", { name: /Roles for French team/ }));
    await userEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Reviewer" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.type(dialog.getByRole("textbox", { name: "Remind after hours" }), "1.5");
    await userEvent.tab();
    await expect(dialog.getByText("Enter a whole number from 1 to 720")).toBeInTheDocument();
    await userEvent.clear(dialog.getByRole("textbox", { name: "Remind after hours" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(save).toHaveBeenLastCalledWith({
        mode: "claim",
        assignees: [{ kind: "team", teamId: "team_fr", roles: ["reviewer"] }],
        claimWithinHours: null,
      }),
    );
    await waitFor(() => expect(saved).toHaveBeenCalled());
  },
};

export const CouldNotSave: Story = {
  args: {
    initial: { mode: "claim", audience: [{ kind: "team", id: "team_de", roles: null }] },
  },
  parameters: {
    msw: {
      handlers: [
        ...lists,
        http.put("*/v1/orgs/:organizationSlug/jobs/:jobId/audience", () =>
          HttpResponse.json(
            { error: "team_not_found", message: "The German team was deleted" },
            { status: 404 },
          ),
        ),
      ],
    },
  },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await expect(await dialog.findByText("German team")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Couldn't change who does this job",
    );
  },
};
