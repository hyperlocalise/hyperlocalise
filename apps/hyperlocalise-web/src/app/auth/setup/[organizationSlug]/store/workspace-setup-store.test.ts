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
import { describe, expect, it } from "vite-plus/test";

import {
  knowledgeNameFromFilename,
  validateKnowledgeFile,
  WorkspaceSetupStore,
} from "./workspace-setup-store";

const ALL_STEPS = { canImportKnowledge: true, canInvite: true };
const PROJECT = { id: "p1", name: "Web app", sourceLocale: "en-US", targetLocales: ["fr-FR"] };

function file(name: string, size = 10) {
  return new File(["x".repeat(size)], name);
}

function storeOnStep(step: "knowledge" | "team", options = ALL_STEPS) {
  const store = new WorkspaceSetupStore("acme", options);
  store.setProjectName("Web app");
  store.setTargetLocales(["fr-FR"]);
  store.beginCreateProject();
  store.completeCreateProject(PROJECT);
  if (step === "team") {
    store.skipKnowledge();
  }
  return store;
}

describe("WorkspaceSetupStore", () => {
  it("counts the workspace step and drops steps the person can't do", () => {
    const full = new WorkspaceSetupStore("acme", ALL_STEPS);
    expect(full.totalSteps).toBe(4);
    expect(full.currentStepNumber).toBe(2);

    const projectOnly = new WorkspaceSetupStore("acme", {
      canImportKnowledge: false,
      canInvite: false,
    });
    expect(projectOnly.totalSteps).toBe(2);
    projectOnly.setProjectName("Docs");
    projectOnly.setTargetLocales(["de-DE"]);
    projectOnly.beginCreateProject();
    projectOnly.completeCreateProject(PROJECT);
    expect(projectOnly.step).toBe("done");
    expect(projectOnly.currentStepNumber).toBe(2);
  });

  it("asks for a name and a target language before creating a project", () => {
    const store = new WorkspaceSetupStore("acme", ALL_STEPS);
    expect(store.beginCreateProject()).toBe(false);
    expect(store.projectErrors).toEqual({
      name: "name_required",
      targetLocales: "target_locales_required",
    });

    store.setProjectName("Web app");
    store.addTargetLocale("ja-JP");
    expect(store.projectErrors).toEqual({});
    expect(store.beginCreateProject()).toBe(true);
    expect(store.beginCreateProject()).toBe(false);
  });

  it("keeps the source language out of the targets", () => {
    const store = new WorkspaceSetupStore("acme", ALL_STEPS);
    store.setTargetLocales(["fr-FR", "en-US"]);
    expect(store.targetLocales).toEqual(["fr-FR"]);
    store.setSourceLocale("fr-FR");
    expect(store.targetLocales).toEqual([]);
    store.addTargetLocale("fr-FR");
    expect(store.targetLocales).toEqual([]);
  });

  it("keeps the draft and shows the error when creating fails", () => {
    const store = new WorkspaceSetupStore("acme", ALL_STEPS);
    store.setProjectName("Web app");
    store.setTargetLocales(["fr-FR"]);
    store.beginCreateProject();
    store.failCreateProject("Nope");
    expect(store.isCreatingProject).toBe(false);
    expect(store.projectRequestError).toBe("Nope");
    expect(store.step).toBe("project");
  });

  it("rejects files the import can't read", () => {
    const store = storeOnStep("knowledge");
    store.setKnowledgeFile("glossary", file("terms.tmx"));
    expect(store.knowledgeFileErrors.glossary).toBe("unsupported_format");
    expect(store.glossary.file).toBeNull();

    store.setKnowledgeFile("glossary", file("terms.tbx"));
    expect(store.knowledgeFileErrors.glossary).toBeUndefined();
    expect(store.glossary.file?.name).toBe("terms.tbx");
  });

  it("moves on once every import went in, and retries only the failed one", () => {
    const store = storeOnStep("knowledge");
    store.setKnowledgeFile("glossary", file("terms.csv"));
    store.setKnowledgeFile("memory", file("memory.tmx"));

    expect(store.beginKnowledgeImports()).toEqual(["glossary", "memory"]);
    store.completeKnowledgeImport("glossary");
    store.failKnowledgeImport("memory", "Bad file");
    store.finishKnowledgeStep();
    expect(store.step).toBe("knowledge");
    expect(store.memory.error).toBe("Bad file");

    store.setKnowledgeFile("glossary", null);
    expect(store.glossary.file?.name).toBe("terms.csv");

    expect(store.beginKnowledgeImports()).toEqual(["memory"]);
    store.completeKnowledgeImport("memory");
    store.finishKnowledgeStep();
    expect(store.step).toBe("team");
    expect(store.currentStepNumber).toBe(4);
  });

  it("checks invite emails and lists each once", () => {
    const store = storeOnStep("team");
    store.setInviteEmail("not-an-email");
    expect(store.addInvite()).toBe(false);
    expect(store.inviteDraftError).toBe("email_invalid");

    store.setInviteEmail(" Camille@Company.com ");
    store.setInviteRole("reviewer");
    expect(store.addInvite()).toBe(true);
    expect(store.inviteEmail).toBe("");

    store.setInviteEmail("camille@company.com");
    expect(store.addInvite()).toBe(false);
    expect(store.inviteDraftError).toBe("email_duplicate");
    expect(store.invites).toEqual([
      { email: "camille@company.com", role: "reviewer", status: "queued", error: null },
    ]);
  });

  it("moves on once every invite went out", () => {
    const store = storeOnStep("team");
    for (const email of ["a@x.com", "b@x.com"]) {
      store.setInviteEmail(email);
      store.addInvite();
    }
    expect(store.beginSendingInvites().map((invite) => invite.email)).toEqual([
      "a@x.com",
      "b@x.com",
    ]);
    store.markInviteSent("a@x.com");
    store.markInviteFailed("b@x.com", "Already a member");
    store.finishTeamStep();
    expect(store.step).toBe("team");
    expect(store.unsentInvites.map((invite) => invite.email)).toEqual(["b@x.com"]);

    store.removeInvite("a@x.com");
    expect(store.invites).toHaveLength(2);
    store.removeInvite("b@x.com");
    store.finishTeamStep();
    expect(store.step).toBe("done");
    expect(store.sentInviteCount).toBe(1);
  });

  it("goes back from the team step to the glossary step", () => {
    const store = storeOnStep("team");
    expect(store.canGoBack).toBe(true);
    store.back();
    expect(store.step).toBe("knowledge");
  });
});

describe("knowledge file helpers", () => {
  it("names a glossary after its file", () => {
    expect(knowledgeNameFromFilename("brand-terms.csv")).toBe("brand-terms");
    expect(knowledgeNameFromFilename(".csv")).toBe(".csv");
  });

  it("limits file size", () => {
    const big = file("terms.csv");
    Object.defineProperty(big, "size", { value: 200 * 1024 * 1024 });
    expect(validateKnowledgeFile("glossary", big)).toBe("file_too_large");
    expect(validateKnowledgeFile("memory", file("tm.csv"))).toBeNull();
    expect(validateKnowledgeFile("memory", file("tm.xlsx"))).toBeNull();
    expect(validateKnowledgeFile("memory", file("tm.xlf"))).toBeNull();
  });
});
