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
import "dotenv/config";

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { knowledgeFlag, loadTranslationGuidelines, projectSearchesGuidelines } = vi.hoisted(() => ({
  knowledgeFlag: vi.fn(),
  loadTranslationGuidelines: vi.fn(),
  projectSearchesGuidelines: vi.fn(),
}));

vi.mock("@/lib/flags/workspace-flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/flags/workspace-flags")>()),
  resolveWorkspaceKnowledgeFlag: knowledgeFlag,
}));

vi.mock("@/lib/translation/context", () => ({ loadTranslationGuidelines }));

vi.mock("@/lib/knowledge-memory/live-project-guidelines", () => ({ projectSearchesGuidelines }));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";

import { loadProjectImageTranslationContextLines } from "./image-translation-context-loader";

const { cleanup, createStoredProjectFixture } = createProjectTestFixture();

beforeEach(() => {
  vi.clearAllMocks();
  knowledgeFlag.mockResolvedValue(true);
  projectSearchesGuidelines.mockResolvedValue(true);
  loadTranslationGuidelines.mockResolvedValue({ text: "Use formal address." });
});

afterEach(cleanup);

async function loadLines(readSourceText: () => Promise<string>) {
  const { organization, project } = await createStoredProjectFixture();
  return loadProjectImageTranslationContextLines({
    organizationId: organization.id,
    projectId: project.id,
    targetLocale: "fr-FR",
    sourceLocale: "en-US",
    readSourceText,
  });
}

describe("loadProjectImageTranslationContextLines", () => {
  it("finds guidelines by the text in the image", async () => {
    const lines = await loadLines(async () => "Trade Futures");

    expect(loadTranslationGuidelines).toHaveBeenCalledWith(
      expect.objectContaining({ sourceText: "Trade Futures" }),
    );
    expect(lines.join("\n")).toContain("Use formal address.");
  });

  it("does not read the image when every guideline always applies", async () => {
    projectSearchesGuidelines.mockResolvedValue(false);
    const readSourceText = vi.fn(async () => "Trade Futures");

    const lines = await loadLines(readSourceText);

    expect(readSourceText).not.toHaveBeenCalled();
    expect(lines.join("\n")).toContain("Use formal address.");
  });

  it("does not read the image when workspace knowledge is off", async () => {
    knowledgeFlag.mockResolvedValue(false);
    const readSourceText = vi.fn(async () => "Trade Futures");

    await loadLines(readSourceText);

    expect(readSourceText).not.toHaveBeenCalled();
    expect(loadTranslationGuidelines).not.toHaveBeenCalled();
  });
});
