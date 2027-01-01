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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { JobComments } from "@/packages/jobs/discussing-jobs/job-comments";

const mocks = vi.hoisted(() => ({
  comments: vi.fn(),
  addComment: vi.fn(),
  editComment: vi.fn(),
  deleteComment: vi.fn(),
  mentions: vi.fn(),
  isVendor: false,
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { job: mocks, inbox: { mentions: mocks.mentions } };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/app-shell/store/app-shell-session-context", () => ({
  useOptionalAppShellSession: () => ({
    isVendor: mocks.isVendor,
    currentUser: { id: "user_mia", name: "Mia Tran", email: "mia@example.com", avatarUrl: null },
  }),
}));
// The component has stories of its own. Here only what it is given matters.
const shown = vi.hoisted(() => ({ props: null as unknown }));
vi.mock("@/packages/jobs/discussing-jobs/job-comments", () => ({
  JobComments: (props: unknown) => {
    shown.props = props;
    return (
      <ul>
        {(props as Shown).comments?.map(({ id, body }) => (
          <li key={id}>{body}</li>
        ))}
      </ul>
    );
  },
}));

import { WorkspaceJobComments } from "./workspace-job-comments";

type Shown = Parameters<typeof JobComments>[0];
const props = () => shown.props as Shown;

const ana = { userId: "user_ana", name: "Ana Souza", avatarUrl: null };
const comment = (id: string, body: string) => ({
  id,
  parentId: null,
  body,
  author: ana,
  mentionedUserIds: [],
  createdAt: "2026-12-01T00:00:00Z",
  editedAt: null,
  canEdit: true,
  canDelete: true,
});

function renderComments() {
  render(
    <IntlProvider locale="en" onError={() => undefined}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <WorkspaceJobComments organizationSlug="acme" projectId="project_1" jobId="job_1" />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("WorkspaceJobComments", () => {
  beforeEach(() => {
    mocks.isVendor = false;
    mocks.comments.mockResolvedValue({ comments: [comment("1", "First")], people: [ana] });
    mocks.mentions.mockResolvedValue({
      mentionSuggestions: {
        users: [
          { userId: "user_ana", displayName: "Ana Souza", email: "ana@example.com" },
          { userId: "user_otto", displayName: "Otto Klein", email: "otto@example.com" },
        ],
        issues: [],
        everyoneCount: 3,
        teams: [],
      },
    });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows what the server answers to a change", async () => {
    renderComments();
    await screen.findByText("First");
    mocks.addComment.mockResolvedValue({
      comments: [comment("1", "First"), comment("2", "Second")],
      people: [ana],
    });
    await props().actions.onCreate({ body: "Second", parentId: null, mentionedUserIds: [] });
    expect(await screen.findByText("Second")).toBeTruthy();
    expect(mocks.addComment).toHaveBeenCalledWith("acme", "job_1", {
      body: "Second",
      parentId: null,
      mentionedUserIds: [],
    });

    mocks.deleteComment.mockResolvedValue({ comments: [], people: [] });
    const onDeleted = vi.fn(() => expect(screen.queryByText("First")).toBeTruthy());
    await props().actions.onDelete("1", onDeleted);
    expect(onDeleted).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByText("First")).toBeNull());
  });

  it("suggests the people on the job before those of the project, each once", async () => {
    renderComments();
    await screen.findByText("First");
    const { users, groups } = await props().actions.searchMentions("");
    expect(users.map(({ displayName }) => displayName)).toEqual(["Ana Souza", "Otto Klein"]);
    expect(groups).toHaveLength(1);
    expect(props().showReaders).toBe(true);
  });

  it("asks a vendor's server for nobody outside the job", async () => {
    mocks.isVendor = true;
    renderComments();
    await screen.findByText("First");
    const { users, groups } = await props().actions.searchMentions("an");
    expect(users.map(({ displayName }) => displayName)).toEqual(["Ana Souza"]);
    expect(groups).toEqual([]);
    expect(mocks.mentions).not.toHaveBeenCalled();
    expect(props().showReaders).toBe(false);
    expect(props().actions.onOpenMention).toBeUndefined();
  });
});
