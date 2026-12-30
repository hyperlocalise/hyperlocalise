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
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ScopeSchema } from "@/lib/harmonia/gen/harmonia/v1/subscribe_pb";
import { IndexedDbReplica } from "@/lib/harmonia/indexed-db-replica";
import { pendingEdit } from "@/lib/harmonia/replica";
import { hasSavedEdits, onSignOut } from "@/lib/harmonia/saved-rows";

import { SIGN_OUT_HREF, signOut, signOutIfLeadsThere } from "./sign-out";

describe("signing out", () => {
  const ended = vi.fn();
  const warn = (event: Event) => event.preventDefault();
  let assign: ReturnType<typeof vi.spyOn>;
  let stop: () => void;

  beforeEach(() => {
    ended.mockReset();
    assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    stop = onSignOut(ended);
  });
  afterEach(() => {
    stop();
    window.removeEventListener("beforeunload", warn);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("leaves live editing running when the person stays with unsaved work", async () => {
    window.addEventListener("beforeunload", warn);
    const confirmLeave = vi.fn(() => false);
    await signOut(confirmLeave);
    expect(confirmLeave).toHaveBeenCalledTimes(1);
    expect(ended).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("asks once when there is unsaved work, and the browser does not ask again", async () => {
    window.addEventListener("beforeunload", warn);
    const confirmLeave = vi.fn(() => true);
    const attempt = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(attempt()).toBe(true);
    await signOut(confirmLeave);
    expect(confirmLeave).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledTimes(1);
    expect(attempt()).toBe(false);
  });

  it("goes without a question when nothing is unsaved", async () => {
    const confirmLeave = vi.fn(() => false);
    await signOut(confirmLeave);
    expect(confirmLeave).not.toHaveBeenCalled();
    expect(ended).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledExactlyOnceWith(SIGN_OUT_HREF);
  });

  it("asks when edits wait in this browser, and keeps them when the person stays", async () => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.stubGlobal("IDBKeyRange", IDBKeyRange);
    const owner = { userId: "alice", organizationId: "org" };
    const scope = create(ScopeSchema, { organizationId: "org", projectId: "p", fileId: "f" });
    const value = { keyId: "a", locale: "fr", text: "Salut" };
    await new IndexedDbReplica().enqueue(
      owner,
      pendingEdit(scope, { case: "saveTranslation", value }),
    );
    const confirmLeave = vi.fn(() => false);
    await signOut(confirmLeave);
    expect(confirmLeave).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
    expect(await hasSavedEdits()).toBe(true);
    confirmLeave.mockReturnValue(true);
    await signOut(confirmLeave);
    expect(assign).toHaveBeenCalledTimes(1);
    expect(await hasSavedEdits()).toBe(false);
  });

  it("takes over only the way to the sign-out page", async () => {
    expect(signOutIfLeadsThere("/org/acme/projects")).toBe(false);
    expect(signOutIfLeadsThere(SIGN_OUT_HREF)).toBe(true);
    await vi.waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith(SIGN_OUT_HREF));
    expect(ended).toHaveBeenCalled();
  });
});
