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
import { describe, expect, it, vi } from "vite-plus/test";

import { CreateWorkspaceController } from "../controllers/create-workspace-controller";
import { CreateWorkspaceStore, validateWorkspaceName } from "./create-workspace-store";

function setup(createsAnotherWorkspace = false) {
  const store = new CreateWorkspaceStore(createsAnotherWorkspace);
  const controller = new CreateWorkspaceController(store);
  const ports = {
    createWorkspace: vi.fn(async () => "fernway"),
    openWorkspace: vi.fn(),
    fallbackErrorMessage: "Something went wrong",
  };
  controller.configure(ports);
  controller.start();
  return { store, controller, ports };
}

describe("validateWorkspaceName", () => {
  it("needs two characters and no reserved words", () => {
    expect(validateWorkspaceName(" a ")).toBe("too_short");
    expect(validateWorkspaceName("Test workspace")).toBe("blocked");
    expect(validateWorkspaceName("Fernway")).toBeNull();
  });
});

describe("CreateWorkspaceController", () => {
  it("creates the workspace in go-svc and opens it", async () => {
    const { store, controller, ports } = setup();
    store.setName("  Fernway ");
    expect(store.slugPreview).toBe("fernway");
    await controller.create();
    expect(ports.createWorkspace).toHaveBeenCalledWith({ name: "Fernway", source: "onboarding" });
    expect(ports.openWorkspace).toHaveBeenCalledWith({ slug: "fernway", name: "Fernway" });
    expect(store.isCreating).toBe(true);
  });

  it("marks a second workspace as another workspace", async () => {
    const { store, controller, ports } = setup(true);
    store.setName("Fernway Labs");
    await controller.create();
    expect(ports.createWorkspace).toHaveBeenCalledWith({
      name: "Fernway Labs",
      source: "another_workspace",
    });
  });

  it("checks the name before calling go-svc", async () => {
    const { store, controller, ports } = setup();
    store.setName("a");
    await controller.create();
    expect(store.nameError).toBe("too_short");
    expect(ports.createWorkspace).not.toHaveBeenCalled();
  });

  it("shows the error and lets the person retry", async () => {
    const { store, controller, ports } = setup();
    ports.createWorkspace.mockRejectedValueOnce(new Error("Try again later"));
    store.setName("Fernway");
    await controller.create();
    expect(store.requestError).toBe("Try again later");
    expect(store.isCreating).toBe(false);
    expect(ports.openWorkspace).not.toHaveBeenCalled();
  });
});
