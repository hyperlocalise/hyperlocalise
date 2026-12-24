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
// @vitest-environment happy-dom

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { OrganizationMembershipRole } from "@/lib/database/types";

import { MembersPageView } from "./members-page-view";
import type { MembersListMember } from "./members-settings-view-model";

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/members",
}));

function renderWithIntl(ui: ReactElement) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );
}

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

function renderMembersPage(overrides: Partial<Parameters<typeof MembersPageView>[0]> = {}) {
  const props: Parameters<typeof MembersPageView>[0] = {
    organizationSlug: "acme",
    members: [createMember()],
    assignableRoles,
    canInvite: true,
    isLoading: false,
    loadError: null,
    isInviteOpen: false,
    inviteEmail: "",
    inviteRole: "member" as const,
    inviteTeams: [
      {
        id: "team-default",
        slug: "default",
        name: "Default team",
        isVendor: false,
        aiDisabled: false,
        memberCount: 1,
        currentUserRole: "manager",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    inviteTeamId: "team-default",
    inviteRequiresTeam: true,
    isLoadingTeams: false,
    teamsLoadError: null,
    isInviting: false,
    removingMember: null,
    isRemoving: false,
    editingMember: null,
    isUpdatingRole: false,
    onInviteOpenChange: vi.fn(),
    onInviteEmailChange: vi.fn(),
    onInviteRoleChange: vi.fn(),
    onInviteTeamIdChange: vi.fn(),
    onInviteSubmit: vi.fn(),
    onRemovingMemberChange: vi.fn(),
    onRemoveMember: vi.fn(),
    onEditingMemberChange: vi.fn(),
    onUpdateRole: vi.fn(),
    ...overrides,
  };

  return { ...renderWithIntl(<MembersPageView {...props} />), props };
}

describe("MembersPageView", () => {
  it("shows role as a badge instead of an inline select", () => {
    renderMembersPage();

    const memberRow = screen.getByRole("row", { name: /Mina Chen/ });
    expect(within(memberRow).getByText("Reviewer")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("keeps the row actions trigger visible without requiring hover", () => {
    renderMembersPage();

    const trigger = screen.getByRole("button", { name: "Actions for Mina Chen" });
    expect(trigger).toBeVisible();
    expect(trigger.className).not.toMatch(/opacity-0/);
  });

  it("opens the change-role dialog from the row actions menu", async () => {
    const user = userEvent.setup();
    const member = createMember();
    const { props } = renderMembersPage({ members: [member] });

    await user.click(screen.getByRole("button", { name: "Actions for Mina Chen" }));
    await user.click(await screen.findByText("Change role..."));

    expect(props.onEditingMemberChange).toHaveBeenCalledWith(member);
  });

  it("updates the role only after confirming in the dialog", async () => {
    const user = userEvent.setup();
    const member = createMember();
    const { props } = renderMembersPage({
      members: [member],
      editingMember: member,
    });

    expect(screen.getByRole("dialog", { name: "Change role" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update role" })).toBeDisabled();

    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /Admin/ }));
    await user.click(screen.getByRole("button", { name: "Update role" }));

    expect(props.onUpdateRole).toHaveBeenCalledWith({
      workosUserId: member.workosUserId,
      role: "admin",
    });
  });

  it("removes a member from the row actions menu instead of a standalone icon", async () => {
    const user = userEvent.setup();
    const member = createMember();
    const { props } = renderMembersPage({ members: [member] });

    expect(screen.queryByRole("button", { name: "Remove Mina Chen" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Actions for Mina Chen" }));
    await user.click(await screen.findByText("Remove member..."));

    expect(props.onRemovingMemberChange).toHaveBeenCalledWith(member);
  });

  it("shows the team selector in the invite dialog for non-operator roles", () => {
    renderMembersPage({ isInviteOpen: true });

    expect(screen.getByText("Team")).toBeInTheDocument();
    expect(screen.getByText("Default team")).toBeInTheDocument();
    expect(
      screen.getByText("Invited members are added to this team so they can access projects."),
    ).toBeInTheDocument();
  });

  it("allows sending an invitation when no teams are listed", () => {
    renderMembersPage({
      isInviteOpen: true,
      inviteTeams: [],
      inviteTeamId: "",
    });

    expect(
      screen.getByText(
        "No teams are listed yet. The default team will be created automatically when you send the invitation.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send invitation" })).toBeEnabled();
  });

  it("hides the team selector when inviting an operator role", () => {
    renderMembersPage({
      isInviteOpen: true,
      inviteRole: "admin",
      inviteRequiresTeam: false,
    });

    expect(screen.queryByText("Team")).not.toBeInTheDocument();
  });

  it("hides the actions menu when the member cannot be managed", () => {
    renderMembersPage({
      members: [
        createMember({
          isCurrentUser: true,
          canUpdateRole: false,
          canRemove: false,
        }),
      ],
    });

    expect(screen.queryByRole("button", { name: "Actions for Mina Chen" })).not.toBeInTheDocument();
  });

  it("offers Leave workspace on the person's own row only", async () => {
    const user = userEvent.setup();
    const onLeaveWorkspace = vi.fn();
    renderMembersPage({
      members: [
        createMember({ isCurrentUser: true, canUpdateRole: false, canRemove: false }),
        createMember({ email: "ada@example.com", displayName: "Ada Lovelace" }),
      ],
      onLeaveWorkspace,
    });

    await user.click(screen.getByRole("button", { name: "Actions for Ada Lovelace" }));
    expect(screen.queryByText("Leave workspace…")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Actions for Mina Chen" }));
    await user.click(await screen.findByText("Leave workspace…"));

    expect(onLeaveWorkspace).toHaveBeenCalled();
  });

  it("leaves out Last active for people who do not manage members", () => {
    renderMembersPage();

    expect(screen.queryByRole("columnheader", { name: /Last active/ })).not.toBeInTheDocument();
  });

  it("loads Last active only when asked", async () => {
    const user = userEvent.setup();
    const onShow = vi.fn();
    renderMembersPage({ lastActive: { status: "hidden", byWorkosUserId: {}, onShow } });

    expect(screen.getByRole("columnheader", { name: /Last active/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show when each member was last active" }));

    expect(onShow).toHaveBeenCalledTimes(1);
  });

  it("shows each member's last activity once loaded", () => {
    renderMembersPage({
      members: [
        createMember(),
        createMember({ workosUserId: "user_002", email: "ada@example.com", displayName: "Ada" }),
      ],
      lastActive: {
        status: "loaded",
        byWorkosUserId: { user_001: "2026-11-30T10:00:00.000Z" },
        onShow: vi.fn(),
      },
    });

    expect(screen.getByText("Nov 30, 2026")).toBeInTheDocument();
    expect(screen.getByText("No recent activity")).toBeInTheDocument();
  });

  it("shows how many projects each member sees and opens one member's list", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    renderMembersPage({
      members: [
        createMember(),
        createMember({
          workosUserId: "user_002",
          email: "ada@example.com",
          displayName: "Ada",
          role: "admin",
        }),
      ],
      projectAccess: {
        status: "loaded",
        byWorkosUserId: {
          user_001: { allProjects: false, projectCount: 3 },
          user_002: { allProjects: true, projectCount: 8 },
        },
        onOpen,
        onRetry: vi.fn<() => void>(),
      },
    });

    expect(screen.getByRole("columnheader", { name: "Projects" })).toBeInTheDocument();
    expect(screen.getByText("All projects")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Show what Mina Chen can see$/ }));

    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ workosUserId: "user_001" }));
  });

  it("shows a retry instead of no projects when project access fails to load", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn<() => void>();
    renderMembersPage({
      canInvite: true,
      projectAccess: {
        status: "error",
        byWorkosUserId: {},
        onOpen: vi.fn<(member: MembersListMember) => void>(),
        onRetry,
      },
    });

    expect(screen.queryByText("—")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Couldn't load · Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("leaves out Projects for people who do not manage members", () => {
    renderMembersPage();

    expect(screen.queryByRole("columnheader", { name: "Projects" })).not.toBeInTheDocument();
  });

  it("links an active member to their contributions", async () => {
    const user = userEvent.setup();
    renderMembersPage({
      members: [createMember({ userId: "0f6a0c1e-8d6b-4f3e-9c2a-1b2c3d4e5f60" })],
    });

    await user.click(screen.getByRole("button", { name: "Actions for Mina Chen" }));

    expect(await screen.findByRole("menuitem", { name: "View contributions" })).toHaveAttribute(
      "href",
      "/org/acme/reports?tab=contributors&person=0f6a0c1e-8d6b-4f3e-9c2a-1b2c3d4e5f60",
    );
  });
});
