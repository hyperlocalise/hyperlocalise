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

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorQueueToolbar } from "./content-editor-queue-toolbar";

const mocks = vi.hoisted(() => ({
  listMembers: vi.fn(),
  listProjectJobs: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      member: { list: mocks.listMembers },
      job: { listProject: mocks.listProjectJobs },
    },
    loading: false,
  }),
}));

const memberId = "0f6b6c3e-4d1a-4c3b-9a55-1f2e3d4c5b6a";

function member(overrides: Record<string, unknown>) {
  return {
    userId: memberId,
    workosUserId: "user_ada",
    email: "ada@example.com",
    firstName: "Ada",
    lastName: "Lovelace",
    displayName: "Ada Lovelace",
    avatarUrl: null,
    role: "member",
    isCurrentUser: false,
    createdAt: "2026-01-01T00:00:00Z",
    status: "active",
    ...overrides,
  };
}

async function openTranslatedBy(props: { queueFilterQualifier?: string } = {}) {
  const user = userEvent.setup();
  const onQueueFilterChange = vi.fn();
  const onQueueFilterQualifierChange = vi.fn();
  renderWithContentEditorProviders(
    <ContentEditorQueueToolbar
      queueFilter={props.queueFilterQualifier ? "translated_by" : "all"}
      queueFilterQualifier={props.queueFilterQualifier}
      onQueueFilterChange={onQueueFilterChange}
      onQueueFilterQualifierChange={onQueueFilterQualifierChange}
      availableQueueFilters={["all", "translated_by"]}
      providerKind="native"
      organizationSlug="acme"
      projectId="project_1"
    />,
  );
  await user.click(screen.getByRole("button", { name: "Filter queue" }));
  const trigger = screen.getByRole("menuitem", { name: "Translated by" });
  await user.hover(trigger);
  trigger.focus();
  await user.keyboard("{ArrowRight}");
  // Pointer clicks inside a Base UI submenu do not land in happy-dom; choose with the keyboard.
  const choose = async (item: HTMLElement) => {
    item.focus();
    await user.keyboard("{Enter}");
  };
  return { choose, onQueueFilterChange, onQueueFilterQualifierChange };
}

describe("Translated by queue filter", () => {
  beforeEach(() => {
    mocks.listMembers.mockReset().mockResolvedValue({
      members: [
        member({}),
        member({
          userId: "11111111-2222-4333-8444-555555555555",
          displayName: "Pending Invite",
          status: "invited",
        }),
      ],
    });
    mocks.listProjectJobs.mockReset().mockResolvedValue({
      jobs: [
        { id: "job_spring", inputPayload: { metadata: { title: "Spring launch" } } },
        { id: "job_0000abcdef", inputPayload: {} },
      ],
    });
  });

  it("lists the agent, active members and the project's recent jobs", async () => {
    await openTranslatedBy();

    expect(await screen.findByRole("menuitem", { name: "Ada Lovelace" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Agent" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "All" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Spring launch" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Job abcdef" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Pending Invite" })).not.toBeInTheDocument();
    expect(mocks.listMembers).toHaveBeenCalledWith("acme");
    expect(mocks.listProjectJobs).toHaveBeenCalledWith("acme", "project_1", { limit: 20 });
  });

  it("filters by a member", async () => {
    const { choose, onQueueFilterChange, onQueueFilterQualifierChange } = await openTranslatedBy();

    await choose(await screen.findByRole("menuitem", { name: "Ada Lovelace" }));

    expect(onQueueFilterChange).toHaveBeenCalledWith("translated_by");
    expect(onQueueFilterQualifierChange).toHaveBeenCalledWith(`user:${memberId}`);
  });

  it("filters by the agent", async () => {
    const { choose, onQueueFilterChange, onQueueFilterQualifierChange } = await openTranslatedBy();

    await choose(screen.getByRole("menuitem", { name: "Agent" }));

    expect(onQueueFilterChange).toHaveBeenCalledWith("translated_by");
    expect(onQueueFilterQualifierChange).toHaveBeenCalledWith("agent");
  });

  it("filters by a job", async () => {
    const { choose, onQueueFilterChange, onQueueFilterQualifierChange } = await openTranslatedBy();

    await choose(await screen.findByRole("menuitem", { name: "Spring launch" }));

    expect(onQueueFilterChange).toHaveBeenCalledWith("translated_by");
    expect(onQueueFilterQualifierChange).toHaveBeenCalledWith("job:job_spring");
  });

  it("does not load members or jobs until the submenu opens", async () => {
    const user = userEvent.setup();
    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        queueFilter="all"
        onQueueFilterChange={vi.fn()}
        availableQueueFilters={["all", "translated_by"]}
        providerKind="native"
        organizationSlug="acme"
        projectId="project_1"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Filter queue" }));

    expect(screen.getByRole("menuitem", { name: "Translated by" })).toBeInTheDocument();
    expect(mocks.listMembers).not.toHaveBeenCalled();
    expect(mocks.listProjectJobs).not.toHaveBeenCalled();
  });
});
