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
import { create } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { describe, expect, it } from "vite-plus/test";

import { QueryReplySchema } from "@/lib/harmonia/gen/harmonia/v1/entities_pb";

import { feedWithReplies } from "./synced-issue";
import type { IssueActivity } from "@/packages/queries/answering-queries/issue-feed";
import type { IssueComment } from "@/packages/queries/answering-queries/issue-feed";
import type { IssueFeedPage } from "./use-issue-feed";
import type { IssueFeedItem } from "@/packages/queries/answering-queries/issue-feed";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 24, 9, minute));
const context = { projectId: "p", organizationId: "o", userId: "me", userName: "Ada" };

function reply(id: string, minute: number, fields: Partial<Parameters<typeof make>[0]> = {}) {
  return make({ id, minute, ...fields });
}
function make(input: {
  id: string;
  minute: number;
  parentId?: string;
  path?: string;
  authorUserId?: string;
  agent?: { status: string; since: Date };
}) {
  return create(QueryReplySchema, {
    id: input.id,
    queryId: "q",
    parentId: input.parentId,
    path: input.path ?? input.id,
    body: `Body of ${input.id}`,
    authorUserId: input.authorUserId ?? "other",
    authorName: input.authorUserId === "me" ? "" : "Grace",
    createdAt: timestampFromDate(at(input.minute)),
    updatedAt: timestampFromDate(at(input.minute)),
    agentAnswer: input.agent && {
      status: input.agent.status,
      updatedAt: timestampFromDate(input.agent.since),
    },
  });
}
const activity = (id: string, minute: number): IssueFeedItem => ({
  kind: "activity",
  activity: { id, type: "status_changed", createdAt: at(minute).toISOString() } as IssueActivity,
});
const thread = (id: string, minute: number, fields: Partial<IssueComment> = {}): IssueFeedItem => ({
  kind: "comment_thread",
  root: { id, createdAt: at(minute).toISOString(), author: null, ...fields } as IssueComment,
  replies: [],
});
const feed = (...pages: IssueFeedPage[]) => ({ pages, pageParams: pages.map(() => null) });
const page = (items: IssueFeedItem[], nextCursor: string | null = null) => ({
  items,
  total: items.length,
  nextCursor,
});
const ids = (items: IssueFeedItem[]) =>
  items.map((item) =>
    item.kind === "activity"
      ? item.activity.id
      : [item.root.id, ...item.replies.map(({ id }) => id)].join(">"),
  );

describe("feedWithReplies", () => {
  it("puts new replies among the activity, drops deleted ones, and nests answers", () => {
    const data = feed(
      page([activity("a1", 1), thread("gone", 2), thread("first", 3), activity("a2", 5)]),
    );
    const { pages } = feedWithReplies(
      data,
      [
        reply("new", 6),
        reply("first", 3),
        reply("first.2", 8, { parentId: "first" }),
        reply("first.1", 7, { parentId: "first" }),
        reply("first.1.1", 9, { parentId: "first.1" }),
      ],
      context,
    );
    expect(ids(pages[0].items)).toEqual(["a1", "first>first.1>first.1.1>first.2", "a2", "new"]);
  });

  it("adds what the person just wrote to a discussion that does not sync", () => {
    const answered = { ...thread("first", 3), replies: [{ id: "first.1" } as IssueComment] };
    const { pages } = feedWithReplies(
      feed(page([activity("a1", 1), answered, thread("second", 4)])),
      [
        reply("under", 7, { parentId: "first.1", path: "" }),
        reply("new", 6, { path: "" }),
        reply("second", 4),
      ],
      context,
      false,
    );
    expect(ids(pages[0].items)).toEqual(["a1", "first>first.1>under", "second", "new"]);
  });

  it("leaves a reply for the page it belongs to", () => {
    const data = feed(page([activity("a1", 1), activity("a2", 5)], "cursor"));
    const { pages } = feedWithReplies(data, [reply("in", 3), reply("later", 9)], context);
    expect(ids(pages[0].items)).toEqual(["a1", "in", "a2"]);
  });

  it("keeps the last thread of a page, whose time REST gives to the microsecond", () => {
    const createdAt = "2026-12-24T09:03:00.123456Z";
    const last = reply("last", 3);
    last.createdAt = { ...last.createdAt!, nanos: 123_456_000 };
    const later = reply("later", 3);
    later.createdAt = { ...later.createdAt!, nanos: 123_457_000 };
    const data = feed(page([activity("a1", 1), thread("last", 3, { createdAt })], "cursor"));
    const { pages } = feedWithReplies(data, [last, later], context);
    expect(ids(pages[0].items)).toEqual(["a1", "last"]);
  });

  it("shows an unsent reply last in its thread, as the person's own, and locked until it is sent", () => {
    const { pages } = feedWithReplies(
      feed(page([thread("root", 1, { canEdit: true, canDelete: true })])),
      [
        reply("mine", 2, { parentId: "root", path: "", authorUserId: "me" }),
        reply("root", 1),
        reply("theirs", 9, { parentId: "root" }),
      ],
      context,
    );
    const [item] = pages[0].items;
    if (item.kind !== "comment_thread") throw new Error("not a thread");
    // An admin may change others' replies, which only REST says.
    expect(item.root.canEdit).toBe(true);
    expect(item.replies.map(({ id }) => id)).toEqual(["theirs", "mine"]);
    expect(item.replies[1]).toMatchObject({
      author: { displayName: "Ada", userId: "me" },
      canEdit: false,
      canDelete: false,
    });
    expect(item.replies[0]).toMatchObject({ author: { displayName: "Grace" }, canEdit: false });
  });

  it("calls an answer failed that the agent has not worked on for long", () => {
    const { pages } = feedWithReplies(
      feed(page([])),
      [
        reply("stuck", 1, { agent: { status: "running", since: new Date(0) } }),
        reply("working", 2, { agent: { status: "running", since: new Date() } }),
      ],
      context,
    );
    const statuses = pages[0].items.map(
      (item) => item.kind === "comment_thread" && item.root.agentReply?.status,
    );
    expect(statuses).toEqual(["failed", "running"]);
  });
});
