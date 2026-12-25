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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import type { OrganizationMembershipRole } from "@/lib/database/types";

import { DoneMark, type DoneMarkState } from "@/components/ui/done-mark";

import { memberPlace, MembersPageView } from "./members-page-view";
import type { MembersListMember } from "./members-settings-view-model";

function createMember(overrides: Partial<MembersListMember> = {}): MembersListMember {
  return {
    workosUserId: "user_001",
    email: "mina@example.com",
    displayName: "Mina Chen",
    avatarUrl: null,
    role: "reviewer",
    isCurrentUser: false,
    status: "active",
    canUpdateRole: true,
    canRemove: true,
    ...overrides,
  };
}

const assignableRoles: OrganizationMembershipRole[] = [
  "admin",
  "localization_manager",
  "developer",
  "reviewer",
  "translator",
  "member",
];

const mina = createMember();
const otto = createMember({
  workosUserId: "user_002",
  email: "otto@example.com",
  displayName: "Otto Park",
  role: "member",
});
const currentUser = createMember({
  workosUserId: "user_003",
  email: "you@example.com",
  displayName: "You",
  role: "admin",
  isCurrentUser: true,
  canUpdateRole: false,
  canRemove: false,
});

const meta = {
  title: "App/Members/Page",
  component: MembersPageView,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      navigation: {
        pathname: "/org/acme/members",
      },
    },
  },
  args: {
    organizationSlug: "acme",
    members: [currentUser, mina, otto],
    assignableRoles,
    canInvite: true,
    isLoading: false,
    loadError: null,
    isInviteOpen: false,
    inviteTeams: [
      {
        id: "team-default",
        slug: "default",
        name: "Default team",
        isVendor: false,
        aiDisabled: false,
        memberCount: 3,
        currentUserRole: "manager",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "team-localization",
        slug: "localization",
        name: "Localization",
        isVendor: false,
        aiDisabled: false,
        memberCount: 2,
        currentUserRole: "manager",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    defaultInviteTeamId: "team-default",
    isLoadingTeams: false,
    teamsLoadError: null,
    removingMember: null,
    isRemoving: false,
    editingMember: null,
    isUpdatingRole: false,
    onInviteOpenChange: fn(),
    onInvite: fn(async () => {}),
    onInvited: fn(),
    onRemovingMemberChange: fn(),
    onRemoveMember: fn(),
    onEditingMemberChange: fn(),
    onUpdateRole: fn(),
  },
} satisfies Meta<typeof MembersPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Members" })).toBeInTheDocument();
    await expect(canvas.getByText("Mina Chen")).toBeInTheDocument();
    await expect(canvas.queryByRole("combobox")).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Actions for Mina Chen" })).toBeInTheDocument();
  },
};

export const ChangeRoleDialogOpen: Story = {
  args: {
    editingMember: mina,
  },
  play: async () => {
    await expect(await screen.findByRole("dialog", { name: "Change role" })).toBeInTheDocument();
    await expect(
      await screen.findByText("Choose a new workspace role for Mina Chen."),
    ).toBeInTheDocument();
  },
};

export const RemoveMember: Story = {
  args: { removingMember: mina },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("alertdialog", { name: "Remove Mina Chen?" }));
    await userEvent.click(dialog.getByRole("button", { name: "Remove member" }));
    await expect(args.onRemoveMember).toHaveBeenCalledWith(mina.workosUserId);
  },
};

export const RevokeInvitation: Story = {
  args: { removingMember: { ...otto, status: "invited" } },
  play: async () => {
    await expect(
      await screen.findByRole("alertdialog", { name: `Revoke the invitation for ${otto.email}?` }),
    ).toBeInTheDocument();
  },
};

export const OpensChangeRoleFromMenu: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Actions for Mina Chen" }));
    await userEvent.click(await screen.findByText("Change role..."));
    await expect(args.onEditingMemberChange).toHaveBeenCalledWith(mina);
  },
};

export const InviteDialogOpen: Story = {
  args: {
    isInviteOpen: true,
  },
  play: async () => {
    await expect(await screen.findByRole("dialog", { name: "Invite member" })).toBeInTheDocument();
    await expect(await screen.findByText("Team")).toBeInTheDocument();
    await expect(await screen.findByText("Default team")).toBeInTheDocument();
  },
};

export const WithProjectAccess: Story = {
  args: {
    lastActive: { status: "hidden", byWorkosUserId: {}, onShow: fn() },
    projectAccess: {
      status: "loaded",
      byWorkosUserId: {
        user_001: { allProjects: false, projectCount: 3 },
        user_002: { allProjects: false, projectCount: 0 },
        user_003: { allProjects: true, projectCount: 8 },
      },
      onOpen: fn(),
      onRetry: fn(),
    },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole("columnheader", { name: "Projects" })).toBeInTheDocument();
    await expect(canvas.getByText("All projects")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /Show what Mina Chen can see$/ }));
    await expect(args.projectAccess?.onOpen).toHaveBeenCalledWith(mina);
  },
};

const marks: Record<string, string> = {
  [memberPlace("ines@example.com")]: "Invitation sent",
  [memberPlace(mina.email, "role")]: "Saved",
};
const done: DoneMarkState = {
  show: fn(),
  labelAt: (place) => marks[place ?? ""] ?? null,
  markAt: (place) => (marks[place ?? ""] ? <DoneMark>{marks[place ?? ""]}</DoneMark> : null),
};

/** What each change says in its own row. Real ones show one at a time and go after two seconds. */
export const AfterChanges: Story = {
  args: {
    members: [
      currentUser,
      { ...mina, role: "localization_manager" },
      createMember({
        workosUserId: "user_004",
        email: "ines@example.com",
        displayName: "Inês Vasconcelos de Albuquerque e Meneses",
        role: "translator",
        status: "invited",
      }),
      otto,
    ],
    done,
    removedMarkAt: (email) => (email === otto.email ? <DoneMark>Removed</DoneMark> : null),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("rowheader", { name: /Otto Park Removed/ })).toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: "Actions for Otto Park" }),
    ).not.toBeInTheDocument();
  },
};
