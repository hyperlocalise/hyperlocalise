// @vitest-environment happy-dom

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
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { observable } from "mobx";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";
import type {
  ContentEditorSegment,
  ContentEditorSegmentComment,
  ContentEditorSegmentCommentInput,
} from "@/packages/strings/describing-strings/string-types";

import {
  ContentEditorCommentThreadsProvider,
  type ContentEditorCommentChanging,
} from "./comment-threads-context";
import { ContentEditorEditorCommentsSection } from "./comments-section";
import {
  contentEditorEditorCommentsFixture,
  createCatEditorCommentsSegment,
} from "./comments.fixture";

function renderCommentsSection(
  overrides: Partial<Parameters<typeof ContentEditorEditorCommentsSection>[0]> = {},
) {
  const segment = createCatEditorCommentsSegment({
    comments: [],
    ...overrides.segment,
  });

  const props = {
    segment,
    isLoading: false,
    canAddComment: true,
    supportsIssueComments: true,
    isPostingComment: false,
    isResolvingComment: false,
    resolvingCommentId: null,
    onAddComment: vi.fn(),
    onResolveComment: vi.fn(),
    ...overrides,
  };

  return {
    props,
    ...renderWithIntl(<ContentEditorEditorCommentsSection {...props} />),
  };
}

describe("ContentEditorEditorCommentsSection", () => {
  it("shows a comment that reaches the store while the string stays open", () => {
    const store = observable({ comments: [] as ContentEditorSegmentComment[] }, undefined, {
      deep: false,
    });
    const segment = Object.defineProperty(createCatEditorCommentsSegment(), "comments", {
      get: () => store.comments,
    });
    const { text } = contentEditorEditorCommentsFixture[0]!;
    renderCommentsSection({ segment });
    expect(screen.queryByText(text)).not.toBeInTheDocument();
    act(() => {
      store.comments = contentEditorEditorCommentsFixture;
    });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("shows the Issue Sheet CTA when the segment has issue comments", () => {
    renderCommentsSection({
      segment: createCatEditorCommentsSegment({
        comments: contentEditorEditorCommentsFixture,
      }),
      onOpenIssueSheet: vi.fn(),
    });

    expect(screen.getByRole("button", { name: "Manage queries" })).toBeInTheDocument();
  });

  it("shows the Issue Sheet CTA when the Issue tab is selected", async () => {
    const user = userEvent.setup();

    renderCommentsSection({
      onOpenIssueSheet: vi.fn(),
    });

    expect(screen.queryByRole("button", { name: "Manage queries" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Issue" }));

    expect(screen.getByRole("button", { name: "Manage queries" })).toBeInTheDocument();
  });

  it("hides the Issue Sheet CTA on the Comment tab when there are no issue comments", () => {
    renderCommentsSection({
      segment: createCatEditorCommentsSegment({
        comments: [contentEditorEditorCommentsFixture[0]!],
      }),
      onOpenIssueSheet: vi.fn(),
    });

    expect(screen.queryByRole("button", { name: "Manage queries" })).not.toBeInTheDocument();
  });

  it("hides the Issue Sheet CTA when no handler is provided", () => {
    renderCommentsSection({
      segment: createCatEditorCommentsSegment({
        comments: contentEditorEditorCommentsFixture,
      }),
    });

    expect(screen.queryByRole("button", { name: "Manage queries" })).not.toBeInTheDocument();
  });

  it("hides the Issue Sheet CTA when issue comments are unsupported", () => {
    renderCommentsSection({
      supportsIssueComments: false,
      segment: createCatEditorCommentsSegment({
        comments: contentEditorEditorCommentsFixture,
      }),
      onOpenIssueSheet: vi.fn(),
    });

    expect(screen.queryByRole("button", { name: "Manage queries" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Issue" })).not.toBeInTheDocument();
  });

  it("invokes onOpenIssueSheet when the Issues button is clicked", async () => {
    const user = userEvent.setup();
    const onOpenIssueSheet = vi.fn();

    renderCommentsSection({
      segment: createCatEditorCommentsSegment({
        comments: contentEditorEditorCommentsFixture,
      }),
      onOpenIssueSheet,
    });

    await user.click(screen.getByRole("button", { name: "Manage queries" }));

    expect(onOpenIssueSheet).toHaveBeenCalledTimes(1);
  });

  it("disables the Issue Sheet CTA while posting a comment", () => {
    renderCommentsSection({
      segment: createCatEditorCommentsSegment({
        comments: contentEditorEditorCommentsFixture,
      }),
      isPostingComment: true,
      onOpenIssueSheet: vi.fn(),
    });

    expect(screen.getByRole("button", { name: "Manage queries" })).toBeDisabled();
  });

  it("disables the Issue Sheet CTA while resolving an issue", () => {
    renderCommentsSection({
      segment: createCatEditorCommentsSegment({
        comments: contentEditorEditorCommentsFixture,
      }),
      isResolvingComment: true,
      resolvingCommentId: "issue-open-1",
      onOpenIssueSheet: vi.fn(),
    });

    expect(screen.getByRole("button", { name: "Manage queries" })).toBeDisabled();
  });

  it("posts a plain comment without issue metadata on the Comment tab", async () => {
    const user = userEvent.setup();
    const onAddComment = vi.fn<(input: ContentEditorSegmentCommentInput) => void>();

    renderCommentsSection({ onAddComment });

    await user.type(screen.getByPlaceholderText("Add a comment..."), "Needs another review pass.");
    await user.click(screen.getByRole("button", { name: "Comment" }));

    expect(onAddComment).toHaveBeenCalledWith({
      text: "Needs another review pass.",
    });
  });

  it("posts an issue with issue metadata on the Issue tab", async () => {
    const user = userEvent.setup();
    const onAddComment = vi.fn<(input: ContentEditorSegmentCommentInput) => void>();

    renderCommentsSection({ onAddComment });

    await user.click(screen.getByRole("tab", { name: "Issue" }));
    await user.type(screen.getByPlaceholderText("Add a comment..."), "Source label is ambiguous.");
    await user.click(screen.getByRole("button", { name: "Raise issue" }));

    expect(onAddComment).toHaveBeenCalledWith({
      text: "Source label is ambiguous.",
      type: "issue",
      issueType: "general_question",
    });
  });
});

describe("comment threads", () => {
  const onReopenComment = vi.fn();

  const onAddComment = vi.fn();
  const upload = vi.fn();
  const imagesFor = vi.fn(() => ({ upload }));

  const following = { list: vi.fn(async () => [] as string[]), set: vi.fn(async () => {}) };
  const changing = {
    edit: vi.fn<ContentEditorCommentChanging["edit"]>(async () => {}),
    delete: vi.fn<ContentEditorCommentChanging["delete"]>(async () => {}),
  };

  function renderThread(
    comment: Partial<ContentEditorSegmentComment>,
    canAddComment = true,
    targetLocale?: string,
    segment?: ContentEditorSegment,
  ) {
    const root = {
      id: "thread_1",
      type: "comment",
      text: "Which cart?",
      author: "Tess",
      locale: "fr",
      canResolve: true,
      ...comment,
    } as ContentEditorSegmentComment;
    renderWithIntl(
      <ContentEditorCommentThreadsProvider
        value={{
          mentions: { search: async () => ({ users: [], issues: [] }) },
          onReopenComment,
          imagesFor,
          following,
          changing,
          canResolve: (thread) => thread.canResolve === true,
        }}
      >
        <ContentEditorEditorCommentsSection
          segment={segment ?? createCatEditorCommentsSegment({ comments: [root] })}
          isLoading={false}
          canAddComment={canAddComment}
          supportsIssueComments={false}
          isPostingComment={false}
          isResolvingComment={false}
          resolvingCommentId={null}
          onAddComment={onAddComment}
          onResolveComment={vi.fn()}
          targetLocale={targetLocale}
        />
      </ContentEditorCommentThreadsProvider>,
    );
  }

  const openMenu = async () =>
    userEvent.click(await screen.findByRole("button", { name: "More actions" }));
  const chooseInMenu = async (name: string) => {
    await openMenu();
    await userEvent.click(await screen.findByRole("menuitem", { name }));
  };
  const openResolved = () => userEvent.click(screen.getByRole("button", { name: /Resolved/ }));

  it("offers neither Edit nor Delete on a comment the person may not change", async () => {
    renderThread({ canEdit: false, canDelete: false });
    await openMenu();
    expect(screen.queryByRole("menuitem", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("saves a changed comment in the thread's own language", async () => {
    renderThread({
      canEdit: true,
      createdAt: "2026-01-01T00:00:00.000Z",
      editedAt: "2026-01-01T00:05:00.000Z",
    });
    expect(screen.getByText(/edited/)).toBeInTheDocument();
    await chooseInMenu("Edit");
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(changing.edit).toHaveBeenCalledWith(
      expect.any(String),
      "thread_1",
      { text: "Which cart?", mentionedUserIds: [] },
      { targetLocale: "fr" },
    );
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("keeps the box open and says why when a changed comment is not saved", async () => {
    changing.edit.mockRejectedValueOnce(new Error("You are offline"));
    renderThread({ canEdit: true });
    await chooseInMenu("Edit");
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByText(/Couldn't save the comment/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("asks before it deletes a comment, then says it is gone", async () => {
    changing.delete.mockImplementationOnce(async (_segment, _comment, onDeleted) => onDeleted());
    renderThread({ canDelete: true });
    await chooseInMenu("Delete");
    expect(await screen.findByText("Delete the comment from Tess?")).toBeInTheDocument();
    expect(changing.delete).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete comment" }));
    expect(await screen.findByText("Comment deleted")).toBeInTheDocument();
    expect(changing.delete).toHaveBeenCalledWith(
      expect.any(String),
      "thread_1",
      expect.any(Function),
      { targetLocale: "fr" },
    );
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
  });

  it("offers Resolve on a thread the person may resolve", () => {
    renderThread({});
    expect(screen.getByRole("button", { name: "Resolve" })).toBeInTheDocument();
  });

  it("offers Reply but not Resolve on someone else's thread", () => {
    renderThread({ canResolve: false });
    expect(screen.getByRole("button", { name: "Reply…" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resolve" })).not.toBeInTheDocument();
  });

  it("does not offer Reopen on someone else's resolved thread", async () => {
    renderThread({ canResolve: false, resolvedAt: "2026-01-01T00:00:00.000Z" });
    await openResolved();
    expect(screen.queryByRole("button", { name: "Reopen" })).not.toBeInTheDocument();
  });

  it("offers Resolve but not Reply when only the thread's language is theirs to edit", () => {
    renderThread({}, false);
    expect(screen.getByRole("button", { name: "Resolve" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reply…" })).not.toBeInTheDocument();
  });

  it("reopens a thread in its own language", async () => {
    renderThread({ resolvedAt: "2026-01-01T00:00:00.000Z" });
    await openResolved();
    await userEvent.click(screen.getByRole("button", { name: "Reopen" }));
    expect(onReopenComment).toHaveBeenCalledWith(expect.any(String), "thread_1", {
      targetLocale: "fr",
    });
  });

  it("lets someone who can only read follow a thread and leave it again", async () => {
    renderThread({ canResolve: false }, false, "de");
    await chooseInMenu("Follow");
    expect(following.list).toHaveBeenLastCalledWith(expect.any(String), { targetLocale: "de" });
    expect(following.set).toHaveBeenLastCalledWith(expect.any(String), "thread_1", true, {
      targetLocale: "de",
    });
    await chooseInMenu("Unfollow");
    expect(following.set).toHaveBeenLastCalledWith(expect.any(String), "thread_1", false, {
      targetLocale: "de",
    });
    await openMenu();
    expect(await screen.findByRole("menuitem", { name: "Follow" })).toBeInTheDocument();
  });

  it("takes the change back and says so when it can't be saved", async () => {
    following.list.mockResolvedValueOnce(["thread_1"]);
    following.set.mockRejectedValueOnce(new Error("offline"));
    renderThread({});
    await chooseInMenu("Unfollow");
    expect(await screen.findByText("Couldn't unfollow the thread. Try again.")).toBeVisible();
    await openMenu();
    expect(await screen.findByRole("menuitem", { name: "Unfollow" })).toBeInTheDocument();
  });

  it("offers no Follow on a resolved thread, or when it is not known who follows", async () => {
    renderThread({ resolvedAt: "2026-01-01T00:00:00.000Z" });
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    cleanup();
    following.list.mockRejectedValueOnce(new Error("not found"));
    renderThread({});
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reply…" })).toBeInTheDocument();
  });

  it("asks again when a comment arrives, as writing in a thread follows it", async () => {
    const root = { id: "thread_1", type: "comment", text: "Which cart?" } as const;
    const store = observable(
      { comments: [root] as unknown as ContentEditorSegmentComment[] },
      undefined,
      { deep: false },
    );
    const segment = Object.defineProperty(createCatEditorCommentsSegment(), "comments", {
      get: () => store.comments,
    });
    renderThread({}, true, undefined, segment);
    await openMenu();
    expect(await screen.findByRole("menuitem", { name: "Follow" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    following.list.mockResolvedValueOnce(["thread_1"]);
    act(() => {
      store.comments = [
        ...store.comments,
        { ...root, id: "reply_1", parentId: "thread_1" } as unknown as ContentEditorSegmentComment,
      ];
    });
    await openMenu();
    expect(await screen.findByRole("menuitem", { name: "Unfollow" })).toBeInTheDocument();
  });

  it("sends a comment that is only a picture, once it is uploaded", async () => {
    let finish: (image: { url: string }) => void = () => {};
    upload.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    renderThread({}, true, "de");
    const send = screen.getByRole("button", { name: "Comment" });
    await screen.findByRole("button", { name: "Add image" });
    await userEvent.upload(
      document.querySelector<HTMLInputElement>("[data-markdown-image-input]")!,
      new File(["png"], "checkout.png", { type: "image/png" }),
    );
    expect(imagesFor).toHaveBeenLastCalledWith(expect.any(String), { targetLocale: "de" });
    expect(send).toBeDisabled();
    finish({ url: "/api/orgs/acme/files/file_1" });
    await waitFor(() => expect(send).toBeEnabled());
    await userEvent.click(send);
    expect(onAddComment).toHaveBeenCalledWith({
      text: "![checkout](/api/orgs/acme/files/file_1)",
      mentionedUserIds: [],
    });
  });

  it("holds back a reply until its picture is uploaded, and shows pictures as buttons", async () => {
    let finish: (image: { url: string }) => void = () => {};
    upload.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    renderThread({ text: "Here: ![cart](/api/orgs/acme/files/file_2)" });
    expect(await screen.findByRole("button", { name: "Open image: cart" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reply…" }));
    const send = await screen.findByRole("button", { name: "Reply" });
    await waitFor(() =>
      expect(document.querySelectorAll("li [data-markdown-image-input]")).toHaveLength(1),
    );
    await userEvent.upload(
      document.querySelector<HTMLInputElement>("li [data-markdown-image-input]")!,
      new File(["png"], "fixed.png", { type: "image/png" }),
    );
    expect(send).toBeDisabled();
    finish({ url: "/api/orgs/acme/files/file_3" });
    await waitFor(() => expect(send).toBeEnabled());
    await userEvent.click(send);
    expect(onAddComment).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "![fixed](/api/orgs/acme/files/file_3)",
        parentCommentId: "thread_1",
      }),
    );
  });

  it("folds a thread that was resolved before, and keeps one open that is resolved here", async () => {
    const root = { id: "thread_1", type: "comment", text: "Which **cart**?", canResolve: true };
    const store = observable(
      { comments: [root] as unknown as ContentEditorSegmentComment[] },
      undefined,
      { deep: false },
    );
    const segment = Object.defineProperty(createCatEditorCommentsSegment(), "comments", {
      get: () => store.comments,
    });
    const resolve = () => {
      store.comments = [
        { ...root, resolvedAt: "2026-01-01T00:00:00.000Z", resolvedBy: "Tess" },
      ] as unknown as ContentEditorSegmentComment[];
    };
    renderThread({}, true, undefined, segment);
    act(resolve);
    expect(screen.getByRole("button", { name: "Reopen" })).toBeInTheDocument();
    cleanup();
    renderThread({}, true, undefined, segment);
    expect(screen.queryByRole("button", { name: "Reopen" })).not.toBeInTheDocument();
    const folded = screen.getByRole("button", { name: /Which cart\? Resolved by Tess/ });
    expect(folded).toHaveAttribute("aria-expanded", "false");
  });

  it("leaves out the middle of a long thread until someone asks for it", async () => {
    const comments = Array.from({ length: 9 }, (_, index) => ({
      id: `comment_${index}`,
      type: "comment",
      text: `Comment ${index}`,
      ...(index ? { parentId: "comment_0" } : {}),
    })) as unknown as ContentEditorSegmentComment[];
    renderThread({}, true, undefined, createCatEditorCommentsSegment({ comments }));
    expect(await screen.findByText("Comment 8")).toBeInTheDocument();
    expect(screen.queryByText("Comment 4")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show 5 more replies" }));
    expect(await screen.findByText("Comment 4")).toBeInTheDocument();
  });

  it("keeps a reply that could not be sent, and says so in its thread", async () => {
    onAddComment.mockRejectedValueOnce(new Error("You are offline."));
    renderThread({});
    await userEvent.click(screen.getByRole("button", { name: "Reply…" }));
    await userEvent.type(await screen.findByRole("textbox", { name: "Write a reply…" }), "Header");
    await userEvent.click(screen.getByRole("button", { name: "Reply" }));
    expect(await screen.findByText("Couldn't send the reply")).toBeVisible();
    expect(screen.getByText("You are offline.")).toBeVisible();
    // The box is still open, and its text can be sent again.
    expect(screen.getByRole("button", { name: "Reply" })).toBeEnabled();
  });
});
