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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ paginate: vi.fn(), getContent: vi.fn() }));

vi.mock("@/lib/agents/github/app", () => ({
  getInstallationOctokit: async () => ({
    paginate: mocks.paginate,
    rest: { pulls: { listFiles: vi.fn() }, repos: { getContent: mocks.getContent } },
  }),
}));
vi.mock("@/lib/log", async () => {
  const { createTestLogger } = await import("@/test/create-test-logger");
  return { createLogger: () => createTestLogger() };
});

import {
  looksLikeTranslationFile,
  pullRequestTouchesTranslationFiles,
} from "./github-pull-request-translation-files";

describe("looksLikeTranslationFile", () => {
  it.each([
    "locales/fr-FR.json",
    "src/i18n/index.ts",
    "public/fr.json",
    "app/src/main/res/values-pt-rBR/plurals.xml",
    "content/zh_Hans/welcome.md",
    "messages.fr.yaml",
    "Resources/Localizable.xcstrings",
    "po/app.pot",
    "i18n.yml",
  ])("takes %s", (path) => {
    expect(looksLikeTranslationFile(path)).toBe(true);
  });

  it.each([
    "README.md",
    "src/app.ts",
    "src/ui/button.tsx",
    "db/schema.sql",
    "package.json",
    "Makefile",
    "cmd/main.go",
  ])("leaves out %s", (path) => {
    expect(looksLikeTranslationFile(path)).toBe(false);
  });
});

describe("pullRequestTouchesTranslationFiles", () => {
  const input = {
    githubInstallationId: "1",
    repositoryFullName: "acme/web",
    pullRequestNumber: 7,
    headSha: "abc",
  };

  beforeEach(() => {
    mocks.paginate.mockReset();
    mocks.getContent.mockReset();
    mocks.getContent.mockRejectedValue(Object.assign(new Error("Not Found"), { status: 404 }));
  });

  it("goes by the paths of the pull request's files", async () => {
    mocks.paginate.mockResolvedValue([{ filename: "src/app.ts" }]);
    await expect(pullRequestTouchesTranslationFiles(input)).resolves.toBe(false);

    // A file moved out of the translations.
    mocks.paginate.mockResolvedValue([
      { filename: "old/copy.json", previous_filename: "locales/fr.json" },
    ]);
    await expect(pullRequestTouchesTranslationFiles(input)).resolves.toBe(true);
  });

  it("takes the files that i18n.yml lists", async () => {
    mocks.paginate.mockResolvedValue([{ filename: "copy/french.json" }]);
    mocks.getContent.mockResolvedValue({
      data: {
        type: "file",
        content: Buffer.from(
          "buckets:\n  json:\n    files:\n      - from: copy/english.json\n        to: copy/french.json\n",
        ).toString("base64"),
      },
    });
    await expect(pullRequestTouchesTranslationFiles(input)).resolves.toBe(true);
    expect(mocks.getContent).toHaveBeenCalledWith(expect.objectContaining({ ref: "abc" }));
  });

  it("reviews when GitHub does not say which files changed", async () => {
    mocks.paginate.mockRejectedValue(new Error("down"));
    await expect(pullRequestTouchesTranslationFiles(input)).resolves.toBe(true);
  });
});
