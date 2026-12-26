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
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { RejectReason, RejectedSchema } from "./gen/harmonia/v1/mutation_pb";
import type { HarmoniaReads } from "./harmonia-provider";
import { queryChange, sendQueryEdit } from "./query-edits";
import { pendingEdit, type EditIntent, type Outcome, type Pending } from "./replica";

const intent: EditIntent = {
  case: "addQueryReply",
  value: { queryId: "query", replyId: "reply", body: "Hello" },
};
const refused: Outcome = {
  rejection: create(RejectedSchema, {
    reason: RejectReason.NOT_FOUND,
    message: "Issue not found",
  }),
};

function setup(connection: "online" | "offline" = "online") {
  const listeners = new Set<(edit: Pending, outcome: Outcome) => void>();
  const edit = pendingEdit({} as Pending["scope"], intent);
  const { mutationId } = edit.mutation;
  const reads = {
    editQueries: vi.fn(async () => mutationId),
    dismiss: vi.fn(async () => {}),
    onSettled: (listener: (edit: Pending, outcome: Outcome) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    watchEdits: (listener: (state: { connection: string }) => void) => {
      listener({ connection });
      return () => {};
    },
  } as unknown as HarmoniaReads;
  const onRefusedLater = vi.fn();
  const settle = (outcome: Outcome) => {
    for (const listener of listeners) listener(edit, outcome);
  };
  const sent = sendQueryEdit(reads, "project", intent, onRefusedLater);
  return { reads, mutationId, listeners, settle, sent, onRefusedLater };
}

beforeEach(() => void vi.stubGlobal("navigator", { onLine: true }));
afterEach(() => void vi.unstubAllGlobals());

it("makes an edit of what REST can change about a query, and of nothing else", () => {
  expect(queryChange("query", { assigneeUserId: null, title: "New", status: undefined })).toEqual({
    case: "updateQuery",
    value: { queryId: "query", assigneeUserId: "", title: "New" },
  });
  expect(queryChange("query", {})).toBeUndefined();
  expect(queryChange("query", { title: "New", isWatching: true })).toBeUndefined();
  expect(queryChange("query", { title: 7 })).toBeUndefined();
});

it("waits for the server while there is a connection", async () => {
  const { sent, settle, listeners } = setup();
  const done = vi.fn();
  void sent.then(done);
  await new Promise((resolve) => setTimeout(resolve));
  expect(done).not.toHaveBeenCalled();
  settle({ version: BigInt(1) });
  await sent;
  expect(listeners.size).toBe(0);
});

it("fails when the server refuses, and does not keep the text a second time", async () => {
  const { sent, settle, reads, mutationId } = setup();
  settle(refused);
  await expect(sent).rejects.toThrow("Issue not found");
  expect(reads.dismiss).toHaveBeenCalledWith([mutationId]);
});

it("is done when offline, and says so if the server refuses later", async () => {
  const { sent, settle, reads, listeners, onRefusedLater } = setup("offline");
  await sent;
  expect(onRefusedLater).not.toHaveBeenCalled();
  settle(refused);
  expect(onRefusedLater).toHaveBeenCalledOnce();
  // The text is not on screen any more, so it stays with the refused edits.
  expect(reads.dismiss).not.toHaveBeenCalled();
  expect(listeners.size).toBe(0);
});
