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

import { WorkspaceSetupStore } from "../store/workspace-setup-store";
import { WorkspaceSetupController, type WorkspaceSetupApi } from "./workspace-setup-controller";

const PROJECT = { id: "p1", name: "Web app", sourceLocale: "en-US", targetLocales: ["fr-FR"] };

function setup(api: Partial<WorkspaceSetupApi> = {}) {
  const store = new WorkspaceSetupStore("acme", { canImportKnowledge: true, canInvite: true });
  const controller = new WorkspaceSetupController(store);
  const mocks = {
    createProject: api.createProject ?? vi.fn(async () => PROJECT),
    importKnowledge: api.importKnowledge ?? vi.fn(async () => undefined),
    invite: api.invite ?? vi.fn(async () => undefined),
  };
  controller.configure({ api: mocks, fallbackErrorMessage: "Something went wrong" });
  controller.start();
  store.setProjectName("  Web app ");
  store.setTargetLocales(["fr-FR"]);
  return { store, controller, mocks };
}

describe("WorkspaceSetupController", () => {
  it("creates the project from the draft and moves on", async () => {
    const { store, controller, mocks } = setup();
    await controller.createProject();
    expect(mocks.createProject).toHaveBeenCalledWith({
      name: "Web app",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    expect(store.project).toEqual(PROJECT);
    expect(store.step).toBe("knowledge");
  });

  it("doesn't call the API for an invalid draft", async () => {
    const { store, controller, mocks } = setup();
    store.setProjectName("");
    await controller.createProject();
    expect(mocks.createProject).not.toHaveBeenCalled();
  });

  it("shows the fallback when an error has no message", async () => {
    const { store, controller } = setup({
      createProject: vi.fn(async () => {
        throw new Error("");
      }),
    });
    await controller.createProject();
    expect(store.projectRequestError).toBe("Something went wrong");
  });

  it("imports each picked file into the new project", async () => {
    const { store, controller, mocks } = setup();
    await controller.createProject();
    const glossary = new File(["a"], "terms.csv");
    store.setKnowledgeFile("glossary", glossary);
    await controller.importKnowledge();
    expect(mocks.importKnowledge).toHaveBeenCalledWith({
      kind: "glossary",
      file: glossary,
      project: PROJECT,
    });
    expect(store.glossary.status).toBe("imported");
    expect(store.step).toBe("team");
  });

  it("stays on the step when an import fails", async () => {
    const { store, controller } = setup({
      importKnowledge: vi.fn(async () => {
        throw new Error("Bad file");
      }),
    });
    await controller.createProject();
    store.setKnowledgeFile("memory", new File(["a"], "tm.tmx"));
    await controller.importKnowledge();
    expect(store.memory).toMatchObject({ status: "failed", error: "Bad file" });
    expect(store.step).toBe("knowledge");
  });

  it("sends invites and keeps the ones that failed", async () => {
    const invite = vi.fn(async ({ email }: { email: string }) => {
      if (email === "b@x.com") throw new Error("Already a member");
    });
    const { store, controller } = setup({ invite });
    await controller.createProject();
    store.skipKnowledge();
    for (const email of ["a@x.com", "b@x.com"]) {
      store.setInviteEmail(email);
      store.addInvite();
    }
    await controller.sendInvites();
    expect(invite).toHaveBeenCalledWith({ email: "a@x.com", role: "translator" });
    expect(store.invites.map(({ email, status }) => [email, status])).toEqual([
      ["a@x.com", "sent"],
      ["b@x.com", "failed"],
    ]);
    expect(store.step).toBe("team");
  });

  it("drops results that land after dispose", async () => {
    let resolve: (project: typeof PROJECT) => void = () => undefined;
    const { store, controller } = setup({
      createProject: vi.fn(() => new Promise<typeof PROJECT>((done) => (resolve = done))),
    });
    const pending = controller.createProject();
    controller.dispose();
    resolve(PROJECT);
    await pending;
    expect(store.project).toBeNull();
  });
});
