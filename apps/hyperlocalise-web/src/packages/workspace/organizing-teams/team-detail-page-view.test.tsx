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

import type { ComponentProps } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { createTeamDetail, createTeamMember, memberDirectoryFixture } from "./teams.fixture";
import { TeamDetailPageView } from "./team-detail-page-view";

function renderWithIntl(ui: ReactElement) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );
}

function renderTeamDetail(overrides: Partial<Parameters<typeof TeamDetailPageView>[0]> = {}) {
  const props = {
    renderMembersLink: (props: ComponentProps<"a">) => <a href="#members" {...props} />,
    teamsLink: <a href="#teams" />,
    renderProjectLink: (projectId: string, props: ComponentProps<"a">) => (
      <a href={`#${projectId}`} {...props} />
    ),
    team: createTeamDetail(),
    canManageTeams: true,
    currentUserWorkosId: "user_001",
    memberDirectory: memberDirectoryFixture,
    isLoading: false,
    isAddMemberOpen: false,
    isEditOpen: false,
    isSavingTeam: false,
    isRemovingMember: false,
    isUpdatingMemberRole: false,
    editingMember: null,
    removingMember: null,
    onAddMemberOpenChange: vi.fn(),
    onEditOpenChange: vi.fn(),
    onAddMember: vi.fn(async () => {}),
    onMembersAdded: vi.fn(),
    onUpdateTeam: vi.fn(),
    onUpdateMemberRole: vi.fn(),
    onEditingMemberChange: vi.fn(),
    onRemoveMember: vi.fn(),
    onRemovingMemberChange: vi.fn(),
    ...overrides,
  };

  return { ...renderWithIntl(<TeamDetailPageView {...props} />), props };
}

describe("TeamDetailPageView", () => {
  it("offers the AI switch for a team, and not for a vendor's team", async () => {
    const onAiDisabledChange = vi.fn();
    renderTeamDetail({ onAiDisabledChange, workspaceAiDisabled: true });
    expect(screen.getByText(/AI is off for the whole workspace/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("switch", { name: "Use AI" }));
    expect(onAiDisabledChange).toHaveBeenCalledExactlyOnceWith(true);
    cleanup();

    renderTeamDetail({ onAiDisabledChange, team: createTeamDetail({ isVendor: true }) });
    expect(screen.queryByRole("switch", { name: "Use AI" })).not.toBeInTheDocument();
  });

  it("shows team roles as badges instead of inline selects", () => {
    renderTeamDetail();

    expect(screen.getByText("Manager")).toBeInTheDocument();
    expect(screen.getAllByText("Member").length).toBeGreaterThan(0);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("opens the change-role dialog from the row actions menu", async () => {
    const user = userEvent.setup();
    const member = createTeamMember({
      workosUserId: "user_002",
      email: "otto@example.com",
      role: "member",
    });
    const { props } = renderTeamDetail();

    await user.click(screen.getByRole("button", { name: "Actions for otto@example.com" }));
    await user.click(await screen.findByText("Change role..."));

    expect(props.onEditingMemberChange).toHaveBeenCalledWith(member);
  });

  it("offers the team role on a vendor team, saying what a manager does there", async () => {
    const user = userEvent.setup();
    const { props } = renderTeamDetail({
      team: { ...createTeamDetail(), isVendor: true },
      isAddMemberOpen: true,
    });

    const dialog = screen.getByRole("dialog", { name: "Add team member" });
    expect(within(dialog).getByText("Role")).toBeInTheDocument();
    expect(within(dialog).getByText("Sees only the tasks given to them.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("checkbox", { name: /sam@example.com/ }));
    await user.click(within(dialog).getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /^Manager/ }));
    // The list says it too, until it has closed.
    expect(
      within(dialog).getAllByText(
        "Sees all of the team's tasks and hands each one to a person in the team.",
      )[0],
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Add member" }));
    expect(props.onAddMember).toHaveBeenCalledWith(expect.objectContaining({ role: "manager" }));
    cleanup();

    renderTeamDetail({ team: { ...createTeamDetail(), isVendor: true } });
    await user.click(screen.getByRole("button", { name: "Actions for otto@example.com" }));
    expect(await screen.findByText("Change role...")).toBeInTheDocument();
  });

  it("updates the team role only after confirming in the dialog", async () => {
    const user = userEvent.setup();
    const member = createTeamMember({
      workosUserId: "user_002",
      email: "otto@example.com",
      role: "member",
    });
    const { props } = renderTeamDetail({ editingMember: member });

    expect(screen.getByRole("dialog", { name: "Change role" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update role" })).toBeDisabled();

    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /^Manager/ }));
    await user.click(screen.getByRole("button", { name: "Update role" }));

    expect(props.onUpdateMemberRole).toHaveBeenCalledWith({
      workosUserId: member.workosUserId,
      role: "manager",
    });
  });

  it("warns before a vendor team loses its only manager", async () => {
    const user = userEvent.setup();
    const warning = /only manager/;
    const team = { ...createTeamDetail(), isVendor: true };
    const manager = team.members[0]!;

    renderTeamDetail({ team, removingMember: manager });
    expect(screen.getByRole("alertdialog")).toHaveTextContent("this team's only manager");
    cleanup();

    renderTeamDetail({ team, editingMember: manager });
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /^Member/ }));
    expect(screen.getByText(warning)).toBeInTheDocument();
    cleanup();

    // Not on another team, nor for someone who is not the only manager.
    renderTeamDetail({ removingMember: manager });
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    cleanup();
    renderTeamDetail({ team, removingMember: team.members[1]! });
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
  });
});
