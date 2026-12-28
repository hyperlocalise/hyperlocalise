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

import type { SyncDraft } from "@/packages/projects/syncing-content/content-sync";

import { WorkspaceSetupStore } from "../store/workspace-setup-store";
import { WorkspaceSetupController, type WorkspaceSetupApi } from "./workspace-setup-controller";

const PROJECT = { id: "p1", name: "Web app", sourceLocale: "en-US", targetLocales: ["fr-FR"] };

function setup(api: Partial<WorkspaceSetupApi> = {}) {
  const store = new WorkspaceSetupStore("acme", { canImportKnowledge: true, canInvite: true });
  const controller = new WorkspaceSetupController(store);
  const mocks = {
    createProject: api.createProject ?? vi.fn(async () => PROJECT),
    inspectSourceFile:
      api.inspectSourceFile ?? vi.fn(async () => ({ sourceLocale: null, hasTranslations: false })),
    uploadSourceFile: api.uploadSourceFile ?? vi.fn(async () => undefined),
    createSync: api.createSync ?? vi.fn(async () => ({ id: "s1" })),
    startSync: api.startSync ?? vi.fn(async () => undefined),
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
    expect(store.step).toBe("content");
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

  it("uploads the picked files as one batch and keeps the ones that failed", async () => {
    const uploadSourceFile = vi.fn(async ({ file }: { file: File }) => {
      if (file.name === "b.json") throw new Error("Not valid JSON");
    });
    const { store, controller } = setup({ uploadSourceFile });
    await controller.createProject();
    await controller.addSourceFiles([new File(["{}"], "a.json"), new File(["{"], "b.json")]);
    await controller.uploadSourceFiles();
    const batches = uploadSourceFile.mock.calls.map(([input]) => input);
    expect(batches[0]).toMatchObject({ batchId: expect.stringMatching(/^workspace-setup-/) });
    expect(batches[1]).toMatchObject({ batchId: expect.stringMatching(/^workspace-setup-/) });
    expect(store.sourceFiles.map(({ status, error }) => [status, error])).toEqual([
      ["uploaded", null],
      ["failed", "Not valid JSON"],
    ]);
    expect(store.step).toBe("content");

    uploadSourceFile.mockResolvedValue(undefined);
    await controller.uploadSourceFiles();
    expect(uploadSourceFile).toHaveBeenCalledTimes(3);
    expect(uploadSourceFile).toHaveBeenLastCalledWith(expect.objectContaining({ batchId: null }));
    expect(store.step).toBe("knowledge");
  });

  it("lists a sync that was saved but didn't start, and starts it again", async () => {
    const startSync = vi.fn(async () => undefined);
    startSync.mockRejectedValueOnce(new Error("Couldn't start"));
    const { store, controller, mocks } = setup({ startSync });
    await controller.createProject();
    const draft = { provider: "github", resourceKey: "acme/app" } as SyncDraft;
    await controller.addSync(draft);
    expect(mocks.createSync).toHaveBeenCalledWith({ draft, project: PROJECT });
    expect(store.syncs).toEqual([
      { id: "s1", provider: "github", name: "acme/app", startError: "Couldn't start" },
    ]);
    await controller.startSync("s1");
    expect(store.syncs[0]!.startError).toBeNull();
    expect(mocks.createSync).toHaveBeenCalledOnce();
  });

  it("lets the form say why a sync can't be saved", async () => {
    const { store, controller } = setup({
      createSync: vi.fn(async () => {
        throw new Error("Folder in use");
      }),
    });
    await controller.createProject();
    await expect(controller.addSync({} as SyncDraft)).rejects.toThrow("Folder in use");
    expect(store.syncs).toEqual([]);
  });

  it("imports each picked file into the new project", async () => {
    const { store, controller, mocks } = setup();
    await controller.createProject();
    store.skipContent();
    const glossary = new File(["a"], "terms.csv");
    store.setKnowledgeFile("glossary", glossary);
    await controller.importKnowledge();
    expect(mocks.importKnowledge).toHaveBeenCalledWith({
      kind: "glossary",
      file: glossary,
      project: PROJECT,
      onSent: expect.any(Function),
    });
    expect(store.glossary.status).toBe("imported");
    expect(store.step).toBe("team");
  });

  it("shows how far each file is while it goes up", async () => {
    const seen: unknown[] = [];
    const { store, controller } = setup({
      uploadSourceFile: vi.fn(async ({ onSent }) => {
        seen.push(store.sourceFiles[0]?.progress);
        onSent(1, 4);
        seen.push(store.sourceFiles[0]?.progress);
        onSent(4, 4);
        seen.push(store.sourceFiles[0]?.progress);
      }),
      importKnowledge: vi.fn(async ({ onSent }) => {
        onSent(1, 2);
        seen.push(store.glossary.progress);
        throw new Error("Bad file");
      }),
    });
    await controller.createProject();
    await controller.addSourceFiles([new File(["{}"], "a.json")]);
    await controller.uploadSourceFiles();
    expect(store.sourceFiles[0]?.progress).toEqual({ state: "done" });
    store.setKnowledgeFile("glossary", new File(["a"], "terms.csv"));
    await controller.importKnowledge();
    expect(store.glossary.progress).toEqual({ state: "failed" });
    expect(seen).toEqual([
      { state: "sending", sent: 0 },
      { state: "sending", sent: 0.25 },
      { state: "finishing" },
      { state: "sending", sent: 0.5 },
    ]);
  });

  it("stays on the step when an import fails", async () => {
    const { store, controller } = setup({
      importKnowledge: vi.fn(async () => {
        throw new Error("Bad file");
      }),
    });
    await controller.createProject();
    store.skipContent();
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
    store.skipContent();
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
