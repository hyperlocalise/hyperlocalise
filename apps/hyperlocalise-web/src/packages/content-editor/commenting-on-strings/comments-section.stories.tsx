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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { MentionReaderProvider } from "@/packages/documents/editing-markdown/mention-reader";
import type {
  ContentEditorSegment,
  ContentEditorSegmentComment,
  ContentEditorSegmentCommentInput,
} from "@/packages/strings/describing-strings/string-types";

import { ContentEditorCommentThreadsProvider } from "./comment-threads-context";
import { ContentEditorEditorCommentsSection } from "./comments-section";
import {
  contentEditorEditorCommentsFixture,
  createCatEditorCommentsSegment,
} from "./comments.fixture";

type CommentsStoryHostProps = {
  initialSegment: ContentEditorSegment;
  isLoading?: boolean;
  canAddComment?: boolean;
  supportsIssueComments?: boolean;
  isPostingComment?: boolean;
  isResolvingComment?: boolean;
  resolvingCommentId?: string | null;
  commentPostError?: string;
  simulatePostDelayMs?: number;
  onOpenIssueSheet?: () => void;
};

function CommentsStoryHost({
  initialSegment,
  isLoading = false,
  canAddComment = true,
  supportsIssueComments = true,
  isPostingComment: forcedPosting,
  isResolvingComment: forcedResolving,
  resolvingCommentId: forcedResolvingId,
  commentPostError,
  simulatePostDelayMs = 0,
  onOpenIssueSheet,
}: CommentsStoryHostProps) {
  const [segment, setSegment] = useState(initialSegment);
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [isResolvingComment, setIsResolvingComment] = useState(false);
  const [resolvingCommentId, setResolvingCommentId] = useState<string | null>(null);

  async function handleAddComment(input: ContentEditorSegmentCommentInput) {
    setIsPostingComment(true);
    if (simulatePostDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, simulatePostDelayMs));
    }

    const nextComment: ContentEditorSegmentComment = {
      id: `local-${crypto.randomUUID()}`,
      type: input.type ?? "comment",
      status: input.type === "issue" ? "unresolved" : null,
      text: input.text,
      createdAt: new Date().toISOString(),
      locale: segment.targetLocale,
      author: "You",
    };

    setSegment((current) => ({
      ...current,
      comments: [...(current.comments ?? []), nextComment],
    }));
    setIsPostingComment(false);
  }

  async function handleResolveComment(commentId: string) {
    setIsResolvingComment(true);
    setResolvingCommentId(commentId);
    if (simulatePostDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, simulatePostDelayMs));
    }

    setSegment((current) => ({
      ...current,
      comments: (current.comments ?? []).map((comment) =>
        comment.id === commentId ? { ...comment, status: "resolved" } : comment,
      ),
    }));
    setIsResolvingComment(false);
    setResolvingCommentId(null);
  }

  return (
    <div className="mx-auto flex min-h-[28rem] max-w-xl items-start bg-background p-8 text-foreground">
      <div className="w-full rounded-xl border border-border bg-card px-5 pb-5">
        <ContentEditorEditorCommentsSection
          segment={segment}
          isLoading={isLoading}
          canAddComment={canAddComment}
          supportsIssueComments={supportsIssueComments}
          isPostingComment={forcedPosting ?? isPostingComment}
          isResolvingComment={forcedResolving ?? isResolvingComment}
          resolvingCommentId={
            forcedResolvingId !== undefined ? forcedResolvingId : resolvingCommentId
          }
          commentPostError={commentPostError}
          onAddComment={handleAddComment}
          onOpenIssueSheet={onOpenIssueSheet}
          onResolveComment={handleResolveComment}
        />
      </div>
    </div>
  );
}

const meta = {
  title: "CAT/Editor Comments Section",
  component: CommentsStoryHost,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    initialSegment: createCatEditorCommentsSegment(),
    isLoading: false,
    canAddComment: true,
    // Crowdin keeps Comment/Issue tabs; native uses ContentEditorEditorIssuesSection instead.
    supportsIssueComments: true,
  },
} satisfies Meta<typeof CommentsStoryHost>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EmptyRaiseIssue: Story = {
  args: {
    initialSegment: createCatEditorCommentsSegment({ comments: [] }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Comments")).toBeInTheDocument();
    await expect(
      canvas.getByText("No comments yet. Ask about this string, or leave a note for the reviewer."),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("tab", { name: "Issue" })).toBeInTheDocument();

    await userEvent.click(canvas.getByRole("tab", { name: "Issue" }));
    await waitFor(() => expect(canvas.getByText("Issue type")).toBeInTheDocument());
    await expect(canvas.getByText("General question")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Raise issue" })).toBeDisabled();
  },
};

export const WithCommentsAndIssues: Story = {
  args: {
    initialSegment: createCatEditorCommentsSegment({
      comments: contentEditorEditorCommentsFixture,
    }),
    onOpenIssueSheet: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("3")).toBeInTheDocument();
    await expect(
      canvas.getByText("Keep the tone closer to product marketing copy."),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText("Is “Social:” meant as a section label or a form field?"),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Resolve" })).toBeInTheDocument();
    await expect(canvas.getAllByText("Issue")).toHaveLength(2);
    await expect(canvas.getByText("Resolved issue")).toBeInTheDocument();

    const issueSheetButton = canvas.getByRole("button", { name: "Manage queries" });
    await expect(issueSheetButton).toBeInTheDocument();
    await userEvent.click(issueSheetButton);
    await expect(args.onOpenIssueSheet).toHaveBeenCalledTimes(1);
  },
};

export const Loading: Story = {
  args: {
    isLoading: true,
    initialSegment: createCatEditorCommentsSegment({
      comments: contentEditorEditorCommentsFixture,
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Comments")).toBeInTheDocument();
    await expect(canvas.getByRole("list")).toHaveAttribute("aria-busy", "true");
  },
};

export const PostingIssue: Story = {
  args: {
    initialSegment: createCatEditorCommentsSegment({ comments: [] }),
    isPostingComment: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("tab", { name: "Issue" }));
    await expect(canvas.getByRole("button", { name: /Posting/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(canvas.getByPlaceholderText("Add a comment...")).toBeDisabled();
  },
};

export const CommentOnly: Story = {
  args: {
    supportsIssueComments: false,
    initialSegment: createCatEditorCommentsSegment({
      comments: [contentEditorEditorCommentsFixture[0]!],
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("tab", { name: "Issue" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Comment" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Manage queries" })).not.toBeInTheDocument();
  },
};

export const IssueSheetCtaWithExistingIssues: Story = {
  args: {
    initialSegment: createCatEditorCommentsSegment({
      comments: contentEditorEditorCommentsFixture,
    }),
    onOpenIssueSheet: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const issueSheetButton = canvas.getByRole("button", { name: "Manage queries" });

    await expect(issueSheetButton).toBeInTheDocument();
    await expect(issueSheetButton).toBeEnabled();

    await userEvent.click(issueSheetButton);
    await expect(args.onOpenIssueSheet).toHaveBeenCalledTimes(1);
  },
};

export const IssueSheetCtaOnIssueTab: Story = {
  args: {
    initialSegment: createCatEditorCommentsSegment({ comments: [] }),
    onOpenIssueSheet: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByRole("button", { name: "Manage queries" })).not.toBeInTheDocument();

    await userEvent.click(canvas.getByRole("tab", { name: "Issue" }));
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Manage queries" })).toBeInTheDocument(),
    );

    await userEvent.click(canvas.getByRole("button", { name: "Manage queries" }));
    await expect(args.onOpenIssueSheet).toHaveBeenCalledTimes(1);
  },
};

export const IssueSheetCtaHiddenOnCommentTab: Story = {
  args: {
    initialSegment: createCatEditorCommentsSegment({
      comments: [contentEditorEditorCommentsFixture[0]!],
    }),
    onOpenIssueSheet: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("tab", { name: "Comment" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(canvas.queryByRole("button", { name: "Manage queries" })).not.toBeInTheDocument();
  },
};

export const IssueSheetCtaDisabledWhilePosting: Story = {
  args: {
    initialSegment: createCatEditorCommentsSegment({
      comments: contentEditorEditorCommentsFixture,
    }),
    isPostingComment: true,
    onOpenIssueSheet: fn(),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("button", { name: "Manage queries" })).toBeDisabled();
  },
};

export const RaiseIssueInteraction: Story = {
  args: {
    initialSegment: createCatEditorCommentsSegment({ comments: [] }),
    onOpenIssueSheet: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("tab", { name: "Issue" }));
    await waitFor(() => expect(canvas.getByText("Issue type")).toBeInTheDocument());
    await expect(canvas.getByText("General question")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Manage queries" })).toBeInTheDocument();

    const input = canvas.getByPlaceholderText("Add a comment...");
    await userEvent.type(input, "Wrong tone for ja-JP.");
    await expect(canvas.getByRole("button", { name: "Raise issue" })).toBeEnabled();

    await userEvent.click(canvas.getByRole("button", { name: "Raise issue" }));
    await waitFor(() => expect(canvas.getByText("Wrong tone for ja-JP.")).toBeInTheDocument());
    await expect(canvas.getByText("1")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Resolve" })).toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: "Manage queries" }));
    await expect(args.onOpenIssueSheet).toHaveBeenCalledTimes(1);
  },
};

const MINA = "11111111-1111-4111-8111-111111111111";

const mentions = {
  search: async () => ({
    users: [
      {
        kind: "user" as const,
        id: "user:grace",
        userId: "grace",
        displayName: "Grace Hopper",
        email: "grace@example.com",
        avatarUrl: null,
        isAgent: false,
      },
    ],
    issues: [],
  }),
};

const following = {
  list: fn(async () => ["tone"]),
  set: fn(async () => {}),
};

const reopenComment = fn().mockResolvedValue(undefined);

/** Projects of our own have threads: a comment with replies, and one that is resolved. */
export const Threads: Story = {
  args: {
    supportsIssueComments: false,
    initialSegment: createCatEditorCommentsSegment({
      comments: [
        {
          ...contentEditorEditorCommentsFixture[0]!,
          id: "tone",
          text: `Too long for the button. [@Mina Translator](mention:user:${MINA}) can it fit in 20 characters?`,
          canResolve: true,
        },
        {
          ...contentEditorEditorCommentsFixture[0]!,
          id: "tone-reply",
          parentId: "tone",
          text: "Done, it now matches the landing page. [@German reviewers](mention:team:de) please look again.",
          author: "Mina Translator",
          authorUserId: MINA,
        },
        {
          ...contentEditorEditorCommentsFixture[0]!,
          id: "length",
          text: "This has to fit in 20 characters.",
          canResolve: true,
          resolvedAt: "2026-06-12T09:00:00.000Z",
          resolvedBy: "Alex Reviewer",
        },
      ],
    }),
  },
  decorators: [
    (Story) => (
      <MentionReaderProvider userId={MINA}>
        <ContentEditorCommentThreadsProvider
          value={{
            writer: { userId: MINA, name: "Mina Translator" },
            mentions,
            following,
            imagesFor: () => ({ upload: async () => ({ url: "/images/claude.png" }) }),
            onReopenComment: reopenComment,
            canResolve: () => true,
          }}
        >
          <Story />
        </ContentEditorCommentThreadsProvider>
      </MentionReaderProvider>
    ),
  ],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Resolved by Alex Reviewer/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Reopen" }));
    await expect(reopenComment).toHaveBeenCalledWith(
      createCatEditorCommentsSegment().id,
      "length",
      { targetLocale: "ja-JP" },
    );
  },
};

const changing = {
  edit: fn(async () => {}),
  delete: fn(async (_segmentId: string, _commentId: string, onDeleted: () => void) => onDeleted()),
};

/** People change and delete what they wrote. A manager can delete anyone's comment. */
export const Changing: Story = {
  args: {
    supportsIssueComments: false,
    initialSegment: createCatEditorCommentsSegment({
      comments: [
        {
          ...contentEditorEditorCommentsFixture[0]!,
          id: "tone",
          author: "Mina Translator",
          authorUserId: MINA,
          canEdit: true,
          canDelete: true,
        },
        {
          ...contentEditorEditorCommentsFixture[0]!,
          id: "tone-reply",
          parentId: "tone",
          text: "The landing page says “Follow us”.",
          editedAt: "2026-06-10T09:40:00.000Z",
        },
      ],
    }),
  },
  decorators: [
    (Story) => (
      <ContentEditorCommentThreadsProvider
        value={{
          writer: { userId: MINA, name: "Mina Translator" },
          mentions,
          changing,
          onReopenComment: reopenComment,
          canResolve: () => true,
        }}
      >
        <Story />
      </ContentEditorCommentThreadsProvider>
    ),
  ],
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body);
    const choose = async (name: string) => {
      // Only the person's own comment has a menu.
      await userEvent.click(await canvas.findByRole("button", { name: "More actions" }));
      await userEvent.click(await body.findByRole("menuitem", { name }));
      await waitFor(() => expect(body.queryByRole("menu")).not.toBeInTheDocument());
    };
    await expect(canvas.getByText(/edited/)).toBeVisible();
    await choose("Edit");
    await userEvent.click(await canvas.findByRole("button", { name: "Save" }));
    await expect(changing.edit).toHaveBeenCalledOnce();
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await choose("Delete");
    await expect(await body.findByText(/Its reply is deleted too/)).toBeVisible();
    await userEvent.click(body.getByRole("button", { name: "Delete comment" }));
    await waitFor(() => expect(canvas.getByText("Comment deleted")).toBeVisible());
    await expect(canvas.queryByText("The landing page says “Follow us”.")).not.toBeInTheDocument();
  },
};

/** Someone who can only read the comments follows a thread, to hear how it goes on. */
export const Following: Story = {
  args: {
    canAddComment: false,
    supportsIssueComments: false,
    initialSegment: createCatEditorCommentsSegment({
      comments: [
        { ...contentEditorEditorCommentsFixture[0]!, id: "tone" },
        {
          ...contentEditorEditorCommentsFixture[0]!,
          id: "length",
          text: "This has to fit in 20 characters.",
        },
      ],
    }),
  },
  decorators: [
    (Story) => (
      <ContentEditorCommentThreadsProvider
        value={{ mentions, following, onReopenComment: reopenComment, canResolve: () => false }}
      >
        <Story />
      </ContentEditorCommentThreadsProvider>
    ),
  ],
  play: async ({ canvas, userEvent }) => {
    const body = within(document.body);
    const menus = await canvas.findAllByRole("button", { name: "More actions" });
    await expect(canvas.getByText("You can read and follow, but not reply.")).toBeVisible();
    await userEvent.click(menus[1]!);
    await userEvent.click(await body.findByRole("menuitem", { name: "Follow" }));
    await expect(following.set).toHaveBeenLastCalledWith(
      createCatEditorCommentsSegment().id,
      "length",
      true,
      undefined,
    );
    await waitFor(() => expect(body.queryByRole("menu")).not.toBeInTheDocument());
    await userEvent.click(menus[1]!);
    const unfollow = await body.findByRole("menuitem", { name: "Unfollow" });
    await waitFor(() => expect(unfollow).toBeVisible());
  },
};

/** A picture in a comment opens at full size, and the box takes pictures too. */
export const Pictures: Story = {
  args: {
    supportsIssueComments: false,
    initialSegment: createCatEditorCommentsSegment({
      comments: [
        {
          ...contentEditorEditorCommentsFixture[0]!,
          id: "cut-off",
          text: "The label is cut off on small phones.\n\n![Checkout](/images/visual-context.png)",
          canResolve: true,
        },
        {
          ...contentEditorEditorCommentsFixture[0]!,
          id: "cut-off-reply",
          parentId: "cut-off",
          text: "It fits with a shorter word.\n\n![Fixed](/images/claude.png)",
          author: "Mina Translator",
        },
      ],
    }),
  },
  decorators: [
    (Story) => (
      <ContentEditorCommentThreadsProvider
        value={{
          mentions,
          imagesFor: () => ({ upload: async () => ({ url: "/images/claude.png" }) }),
          onReopenComment: reopenComment,
          canResolve: () => true,
        }}
      >
        <Story />
      </ContentEditorCommentThreadsProvider>
    ),
  ],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const picture = await canvas.findByRole("button", { name: "Open image: Checkout" });
    await waitFor(() => expect((picture as HTMLImageElement).naturalWidth).toBeGreaterThan(0));
    await expect(picture.getBoundingClientRect().height).toBeLessThanOrEqual(160);

    await userEvent.click(picture);
    const viewer = await within(document.body).findByRole("dialog", { name: "Checkout" });
    await waitFor(() => expect(viewer).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(viewer).not.toBeInTheDocument());

    await userEvent.upload(
      canvasElement.querySelector<HTMLInputElement>("[data-markdown-image-input]")!,
      new File(["png"], "New.png", { type: "image/png" }),
    );
    await canvas.findByRole("img", { name: "New" });
    // Typing goes on below the picture and does not replace it.
    await userEvent.keyboard("Like this?");
    await canvas.findByText("Like this?");
    await expect(canvas.getByRole("img", { name: "New" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Comment" })).toBeEnabled();
  },
};
