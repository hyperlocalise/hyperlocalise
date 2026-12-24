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
import { create } from "@bufbuild/protobuf";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { ScopeSchema } from "@/lib/harmonia/gen/harmonia/v1/subscribe_pb";
import { HarmoniaProvider, useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import { IndexedDbReplica, UNSENT_AFTER_MS } from "@/lib/harmonia/indexed-db-replica";
import { emptyCache, pendingEdit } from "@/lib/harmonia/replica";

import { renderWithContentEditorProviders } from "../shared/content-editor-test-utils";
import { ContentEditorSyncStatus } from "./content-editor-sync-status";

const getAccessToken = vi.fn();
vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  useAccessToken: () => ({ getAccessToken, refresh: getAccessToken }),
}));
vi.mock("../workspace/content-editor-workspace-context", () => ({
  useContentEditorWorkspace: () => ({
    edits: null,
    segments: { pendingWrites: new Map(), hasFailedWrite: false },
  }),
}));

const owner = { userId: "alice", organizationId: "org" };
const other = { userId: "alice", organizationId: "other" };
const scope = create(ScopeSchema, { organizationId: "org", fileId: "f", locale: "fr" });
const save = (createdAt: number) => ({
  ...pendingEdit(scope, {
    case: "saveTranslation",
    value: { keyId: "a", locale: "fr", text: "Salut" },
  }),
  createdAt,
});
let reads: unknown;
function Reads() {
  reads = useHarmoniaReads();
  return null;
}
const open = () =>
  renderWithContentEditorProviders(
    <HarmoniaProvider enabled={false} userId="alice" organizationId="org" sessionUserId="s">
      <Reads />
      <ContentEditorSyncStatus />
    </HarmoniaProvider>,
  );

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("connects to nothing, shows nothing and stores nothing with the flag off", async () => {
  const connect = vi.fn();
  vi.stubGlobal("WebSocket", connect);
  open();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(reads).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("");
  expect(connect).not.toHaveBeenCalled();
  expect(getAccessToken).not.toHaveBeenCalled();
  expect(await indexedDB.databases()).toEqual([]);
});

it("offers the text of edits left from when the flag was on, and deletes the copies", async () => {
  const replica = new IndexedDbReplica();
  await replica.enqueue(owner, save(Date.now() - UNSENT_AFTER_MS));
  await replica.store(owner, scope, emptyCache("7"));
  await replica.store(other, scope, emptyCache("8"));
  const { clientId } = await replica.queue(owner);

  open();
  fireEvent.click(await screen.findByRole("button", { name: "1 change not saved" }));
  expect(screen.getByText("Salut")).toBeTruthy();
  expect(screen.getByText(/Live editing was turned off/)).toBeTruthy();
  expect((await replica.load(owner, scope)).cursor).toBe("");
  // Nobody else's are kept in this browser either.
  expect((await replica.load(other, scope)).cursor).toBe("");
  // A new client, because the server expects the old one's edits without a gap.
  const queue = await replica.queue(owner);
  expect(queue).toMatchObject({ edits: [], counter: BigInt(0) });
  expect(queue.clientId).not.toBe(clientId);

  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  await vi.waitFor(() => expect(screen.queryByRole("button")).toBeNull());
  expect((await replica.queue(owner)).rejected).toEqual([]);
});

it("leaves an edit that another tab can still be sending", async () => {
  const replica = new IndexedDbReplica();
  await replica.enqueue(owner, save(Date.now()));
  open();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByRole("button")).toBeNull();
  expect((await replica.queue(owner)).edits).toHaveLength(1);
});
