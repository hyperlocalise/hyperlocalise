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
import type { Decorator, Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, screen, within } from "storybook/test";

import {
  issueDetailColumnsErrorMswHandlers,
  issueDetailLoadingMswHandlers,
  issueDetailNotSubscribedMswHandlers,
  issueDetailUnavailableMswHandlers,
  issueSheetMswHandlers,
} from "../../projects/[projectId]/issue-sheet/_components/issue-sheet-msw-handlers";
import {
  issueSheetIssuesFixture,
  issueSheetOrganizationSlug,
  issueSheetProjectId,
} from "../../projects/[projectId]/issue-sheet/_components/issue-sheet.fixture";
import { AppShellSessionProvider } from "@/components/app-shell/store/app-shell-session-context";
import { IssueDetailPanel } from "./issue-detail-panel";
import type {
  IssueComment,
  IssueCommentAgentReply,
} from "@/packages/queries/answering-queries/issue-feed";

const issue = issueSheetIssuesFixture[0];

const meta = {
  title: "App/Queries/Detail Panel",
  component: IssueDetailPanel,
  decorators: [
    (Story) => (
      <div className="flex h-dvh flex-col">
        <Story />
      </div>
    ),
  ],
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${issueSheetOrganizationSlug}/projects/${issueSheetProjectId}/issue-sheet/${issue.id}`,
      },
    },
  },
  globals: { viewport: { value: "desktop", isRotated: false } },
  args: {
    organizationSlug: issueSheetOrganizationSlug,
    projectId: issueSheetProjectId,
    issueId: issue.id,
    canDelete: true,
  },
} satisfies Meta<typeof IssueDetailPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  parameters: {
    msw: {
      handlers: issueSheetMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByDisplayValue("Source string needs context"),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Linked string")).toBeInTheDocument();
    await expect(await canvas.findByText("Owner note")).toBeInTheDocument();
    const unsubscribe = await canvas.findByRole("button", { name: "Unsubscribe" });
    await expect(unsubscribe).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Mina Chen" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Otto Klein" })).toBeInTheDocument();
    const commentsEmptyState = await canvas.findByText(
      "No comments or activity yet. Start the discussion.",
    );
    await waitFor(() => expect(commentsEmptyState).toBeVisible());
    await expect(
      unsubscribe.compareDocumentPosition(commentsEmptyState) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const openInContentEditor = await canvas.findByRole("link", { name: "Open in editor" });
    await expect(openInContentEditor).toHaveAttribute("target", "_blank");
    await waitFor(async () =>
      expect(await canvas.findAllByRole("link", { name: "Open in editor" })).toHaveLength(1),
    );
    await expect(
      await canvas.findByRole("button", { name: "Collapse properties" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Query actions" })).toBeInTheDocument();
  },
};

/** An open query that blocks this one is listed in the status panel. */
export const Blocked: Story = {
  decorators: [(Story, context) => withAgent(Story, context)],
  parameters: {
    msw: {
      handlers: [
        http.get(
          "*/v1/orgs/:organizationSlug/projects/:projectId/issue-sheet/:issueId/relationships",
          () =>
            HttpResponse.json({
              relationships: [
                {
                  id: "rel_1",
                  presentedKind: "blocked_by",
                  otherIssue: {
                    issueId: "issue_blocking",
                    projectId: issueSheetProjectId,
                    title: "Is the save button used on every page?",
                    status: "in_progress",
                  },
                  createdAt: "2026-06-07T12:00:00.000Z",
                },
              ],
            }),
        ),
        ...issueSheetMswHandlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("Blocked by")).toBeVisible());
  },
};

const agentAuthor = {
  kind: "agent",
  userId: null,
  displayName: "Hyperlocalise",
  email: null,
  avatarUrl: null,
};

function agentReplyParameters(
  agentReply: IssueCommentAgentReply,
  replies: readonly Partial<IssueComment>[] = [],
) {
  const root = {
    id: "comment_1",
    issueId: issue.id,
    projectId: issueSheetProjectId,
    parentId: null,
    path: "1",
    depth: 0,
    body: "[@Hyperlocalise](mention:agent:hyperlocalise) where does this string show?",
    author: {
      kind: "user",
      userId: "user_mina",
      displayName: "Mina Chen",
      email: null,
      avatarUrl: null,
    },
    createdAt: "2026-06-07T12:00:00.000Z",
    canEdit: false,
    canDelete: false,
    agentReply,
  };
  return {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/projects/:projectId/issue-sheet/:issueId/feed", () =>
          HttpResponse.json({
            items: [
              {
                kind: "comment_thread",
                root,
                replies: replies.map((reply) => ({ ...root, agentReply: undefined, ...reply })),
              },
            ],
            total: 1,
            nextCursor: null,
          }),
        ),
        ...issueSheetMswHandlers,
      ],
    },
  };
}

const withAgent: Decorator = (Story) => (
  <AppShellSessionProvider
    canAskAgentInQueries
    canDeleteQueries
    currentUser={{ name: "Mina Chen", email: "mina@example.com", avatarUrl: null }}
  >
    <Story />
  </AppShellSessionProvider>
);

/** The assignee opens a list of people and the agent, as `A` does. */
export const AssigneeMenu: Story = {
  decorators: [withAgent],
  parameters: { msw: { handlers: issueSheetMswHandlers } },
  play: async ({ canvas }) => {
    const [assignee] = await canvas.findAllByRole("button", { name: /^Select assignee/ });
    await waitFor(() => expect(assignee!).toBeEnabled());
    await userEvent.click(assignee!);
    await waitFor(async () =>
      expect(await screen.findByRole("option", { name: /Hyperlocalise/ })).toBeVisible(),
    );
  },
};

const saveFails = http.patch(
  "*/v1/orgs/:organizationSlug/projects/:projectId/issue-sheet/:issueId",
  () =>
    HttpResponse.json(
      { error: "internal", message: "The server is busy. Try again in a minute." },
      { status: 500 },
    ),
);

/** What they wrote stays, with the reason right under it. */
export const TitleNotSaved: Story = {
  parameters: { msw: { handlers: [saveFails, ...issueSheetMswHandlers] } },
  play: async ({ canvas }) => {
    await userEvent.type(await canvas.findByDisplayValue("Source string needs context"), " soon");
    await userEvent.tab();
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't save changes");
  },
};

/** The fields of the side panel say it at its top. */
export const StatusNotSaved: Story = {
  parameters: { msw: { handlers: [saveFails, ...issueSheetMswHandlers] } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /^Status: / }));
    await userEvent.click(await screen.findByRole("option", { name: "Resolved" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't save changes");
  },
};

/** Each field says that it is saved, beside itself. */
export const FieldsSaved: Story = {
  parameters: { msw: { handlers: issueSheetMswHandlers } },
  play: async ({ canvas }) => {
    await userEvent.type(await canvas.findByDisplayValue("Source string needs context"), " soon");
    await userEvent.tab();
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());

    const status = canvas.getByRole("button", { name: /^Status: / });
    await waitFor(() => expect(status).toBeEnabled());
    await userEvent.click(status);
    await userEvent.click(await screen.findByRole("option", { name: "Resolved" }));
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: /^Status: / }).closest("li")).toHaveTextContent(
        "Saved",
      ),
    );
    await expect(document.querySelector("[data-sonner-toast]")).toBeNull();
  },
};

const feedPath = "*/v1/orgs/:organizationSlug/projects/:projectId/issue-sheet/:issueId";

function comment(id: string, body: string, parentId: string | null = null) {
  return {
    id,
    issueId: issue.id,
    projectId: issueSheetProjectId,
    parentId,
    path: parentId ? `${parentId}.${id}` : id,
    depth: parentId ? 1 : 0,
    body,
    author: {
      kind: "user",
      userId: "user_mina",
      displayName: "Mina Chen",
      email: null,
      avatarUrl: null,
    },
    createdAt: "2026-06-07T12:00:00.000Z",
    canEdit: true,
    canDelete: true,
  };
}

/** A deleted comment stays for a moment to say so, and a new one is confirmed where it was written. */
export const CommentsChanged: Story = {
  decorators: [withAgent],
  parameters: {
    msw: {
      handlers: [
        http.get(`${feedPath}/feed`, () =>
          HttpResponse.json({
            items: [
              {
                kind: "comment_thread",
                root: comment("c1", "Is this one item or many?"),
                replies: [comment("c2", "Both can happen.", "c1")],
              },
            ],
            total: 1,
            nextCursor: null,
          }),
        ),
        http.post(`${feedPath}/comments`, () => HttpResponse.json({}, { status: 201 })),
        http.delete(
          `${feedPath}/comments/:commentId`,
          () => new HttpResponse(null, { status: 204 }),
        ),
        ...issueSheetMswHandlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    const buttons = await canvas.findAllByRole("button", { name: "Delete" });
    await userEvent.click(buttons[1]!);
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Delete comment" }));
    await waitFor(() => expect(canvas.getByText("Comment deleted")).toBeVisible());

    const editors = document.querySelectorAll<HTMLElement>("[contenteditable=true]");
    await userEvent.click(editors[editors.length - 1]!);
    await userEvent.keyboard("Thanks, that helps.");
    const send = canvas.getAllByRole("button", { name: "Send" }).at(-1)!;
    await waitFor(() => expect(send).toBeEnabled());
    await userEvent.click(send);
    await waitFor(() => expect(canvas.getByText("Comment posted")).toBeVisible());
  },
};

/** Someone mentioned the agent, which is searching the project's repositories. */
export const AgentFindingContext: Story = {
  decorators: [withAgent],
  parameters: agentReplyParameters({ status: "running", errorCode: null, replyCommentId: null }),
  play: async ({ canvas }) => {
    // Under the comment, and in the side panel.
    await waitFor(() => expect(canvas.getAllByText("Finding context")).toHaveLength(2));
  },
};

export const AgentReplied: Story = {
  decorators: [withAgent],
  parameters: agentReplyParameters(
    { status: "done", errorCode: null, replyCommentId: "comment_2" },
    [
      {
        id: "comment_2",
        parentId: "comment_1",
        path: "1.2",
        depth: 1,
        author: agentAuthor as IssueComment["author"],
        createdAt: "2026-06-07T12:01:00.000Z",
        body: "**What it is:** The label of the main button in the checkout form.\n\n**Where it shows:** Checkout, under the payment details. It stays the same while the payment is sent.\n\n**Translation guidance:** An action, so use a verb. Keep it under 20 characters, because the button does not wrap.",
      },
    ],
  ),
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText(/main button in the checkout form/)).toBeVisible(),
    );
  },
};

export const AgentReplyFailed: Story = {
  decorators: [withAgent],
  parameters: agentReplyParameters({
    status: "failed",
    errorCode: "repository_not_enabled",
    replyCommentId: null,
  }),
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByRole("link", { name: "Repository settings" })).toBeVisible(),
    );
    await waitFor(() =>
      expect(canvas.getAllByRole("button", { name: "Try again" })).toHaveLength(2),
    );
  },
};

export const WithExternalLink: Story = {
  args: {
    issueId: "issue_external_ref",
  },
  parameters: {
    msw: {
      handlers: issueSheetMswHandlers,
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${issueSheetOrganizationSlug}/projects/${issueSheetProjectId}/issue-sheet/issue_external_ref`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByDisplayValue("Copy review tracked in Jira"),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("link", { name: "Open in editor" })).not.toBeInTheDocument();
    const jiraLink = await canvas.findByRole("link", { name: "View in Jira" });
    await expect(jiraLink).toHaveAttribute("href", "https://jira.example.com/browse/LOC-42");
    await expect(jiraLink).toHaveAttribute("target", "_blank");
  },
};

export const MinimizedSidebar: Story = {
  args: {
    defaultSidebarOpen: false,
  },
  parameters: {
    msw: {
      handlers: issueSheetMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByDisplayValue("Source string needs context"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("button", { name: "Expand properties" }),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /^Status:/ })).not.toBeInTheDocument();
    await expect(canvas.queryByText("Reporter")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Created")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Updated")).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: "Expand properties" }));
    await expect(
      await canvas.findByRole("button", { name: "Collapse properties" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: /^Status:/ })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Select source file:/ })).toBeInTheDocument();
    await expect(canvas.queryByText("Reporter")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Created")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Updated")).not.toBeInTheDocument();
  },
};

export const NotSubscribed: Story = {
  parameters: {
    msw: {
      handlers: issueDetailNotSubscribedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByDisplayValue("Source string needs context"),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Subscribe" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Mina Chen" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Otto Klein" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Notifications" })).not.toBeInTheDocument();
  },
};

export const WithCustomFields: Story = {
  parameters: {
    msw: {
      handlers: issueSheetMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByDisplayValue("Source string needs context"),
    ).toBeInTheDocument();

    await expect(await canvas.findByText("Context")).toBeInTheDocument();
    await expect(canvas.getByText("Acceptance criteria")).toBeInTheDocument();
    await expect(
      canvas.getByText("Confirm CTA meaning with product before translation."),
    ).toBeInTheDocument();

    await expect(await canvas.findByText("Sprint")).toBeInTheDocument();
    await expect(canvas.getByText("Sprint 24")).toBeInTheDocument();
    await expect(canvas.getByText("Component")).toBeInTheDocument();
    await expect(canvas.getByDisplayValue("Checkout")).toBeInTheDocument();
    await expect(canvas.getByText("Reviewer")).toBeInTheDocument();
    await expect(canvas.getByText("Mina Chen")).toBeInTheDocument();
  },
};

export const WithFilledEnrichment: Story = {
  args: {
    issueId: issueSheetIssuesFixture[2].id,
  },
  parameters: {
    msw: {
      handlers: issueSheetMswHandlers,
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${issueSheetOrganizationSlug}/projects/${issueSheetProjectId}/issue-sheet/${issueSheetIssuesFixture[2].id}`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByDisplayValue("QA failure on hero headline"),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByText("Suggested shorter headline: Willkommen zurück"),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText("German headline fits the hero without wrapping on mobile."),
    ).toBeInTheDocument();
    await expect(canvas.getByDisplayValue("Marketing")).toBeInTheDocument();
    await expect(canvas.getByText("Sprint 24")).toBeInTheDocument();
  },
};

export const ColumnsLoadError: Story = {
  parameters: {
    msw: {
      handlers: issueDetailColumnsErrorMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByDisplayValue("Source string needs context"),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Couldn't load custom fields.")).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    await expect(canvas.queryByText("Sprint")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Context")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Acceptance criteria")).not.toBeInTheDocument();
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: issueDetailLoadingMswHandlers,
    },
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(
      0,
    );
  },
};

export const Unavailable: Story = {
  parameters: {
    msw: {
      handlers: issueDetailUnavailableMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Couldn't load this issue.")).toBeInTheDocument();
  },
};

export const DeleteQuery: Story = {
  parameters: Default.parameters,
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Query actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: /^Delete .+-\d+\?$/ }));
    await expect(dialog.getByRole("button", { name: "Delete query" })).toBeEnabled();
  },
};

/** The replies go with it, so the question counts them. A failure stays in the question. */
export const DeleteCommentFailed: Story = {
  decorators: [withAgent],
  parameters: {
    msw: {
      handlers: [
        http.delete(`${feedPath}/comments/:commentId`, () =>
          HttpResponse.json(
            { error: "forbidden", message: "Only the author can delete this comment." },
            { status: 403 },
          ),
        ),
        ...CommentsChanged.parameters!.msw.handlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    const buttons = await canvas.findAllByRole("button", { name: "Delete" });
    await userEvent.click(buttons[0]!);
    const dialog = within(
      await screen.findByRole("alertdialog", { name: /^Delete the comment from / }),
    );
    await expect(dialog.getByText(/Its reply is deleted too/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Delete comment" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent("Couldn't delete the comment");
  },
};
