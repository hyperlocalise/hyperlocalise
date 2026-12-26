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
// @vitest-environment happy-dom

import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider, createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { createProjectFileRecord, providerProjectFilesFixture } from "./project-files.fixture";
import {
  buildProjectFileActionCapabilities,
  canUseTranslationAsSource,
  useProjectFileActions,
} from "./use-project-file-actions";

function IntlWrapper({ children }: { children: ReactNode }) {
  return (
    <IntlProvider locale="en" messages={{}}>
      {children}
    </IntlProvider>
  );
}

function renderProjectFileActions({
  file = createProjectFileRecord(),
  highlightLocale = "fr-FR",
  projectTargetLocales = ["vi", "fr-FR"],
  branch = "main",
}: Partial<Parameters<typeof useProjectFileActions>[0]> = {}) {
  return renderHook(
    () =>
      useProjectFileActions({
        organizationSlug: "acme",
        projectId: "project_website",
        file,
        highlightLocale,
        projectTargetLocales,
        sourceLocale: "en-US",
        nativeSourcePaths: ["marketing/home.json", "marketing/pricing.json"],
        branch,
      }),
    { wrapper: IntlWrapper },
  );
}

describe("useProjectFileActions", () => {
  it("enables CAT and agent translation for a stored native file in a supported format", () => {
    const { result } = renderProjectFileActions({
      file: createProjectFileRecord({
        sourcePath: "marketing/home.json",
        storedFileId: "file_home_json",
      }),
    });

    expect(result.current.isNativeFile).toBe(true);
    expect(result.current.canOpenEditor).toBe(true);
    expect(result.current.canTranslateWithAgent).toBe(true);
    expect(result.current.translateDisabledTitle).toBeUndefined();
    expect(result.current.contentEditorHref).toBe(
      "/org/acme/projects/project_website/files/content-editor?sourcePath=marketing%2Fhome.json&locale=fr-FR&branch=main",
    );
    expect(result.current.stableTargetLocales).toEqual(["vi", "fr-FR"]);

    act(() => result.current.setTranslateDialogOpen(true));

    expect(result.current.translateDialogOpen).toBe(true);
  });

  it("keeps provider files out of native-only agent translation flows", () => {
    const providerFile = providerProjectFilesFixture[0]!;
    const { result } = renderProjectFileActions({
      file: providerFile,
      projectTargetLocales: ["vi"],
    });

    expect(result.current.isNativeFile).toBe(false);
    expect(result.current.canOpenEditor).toBe(true);
    expect(result.current.canTranslateWithAgent).toBe(false);
    expect(result.current.contentEditorHref).toBe(
      "/org/acme/projects/project_website/files/content-editor?sourcePath=crowdin%2Fhome.json&locale=fr-FR&branch=main&externalResourceId=file_home_json",
    );
  });

  it("disables agent translation when the native file is not runnable", () => {
    const unsupportedFile = createProjectFileRecord({
      sourcePath: "marketing/brief.rtf",
      storedFileId: "file_brief_rtf",
    });
    const missingStoredFile = createProjectFileRecord({
      sourcePath: "marketing/home.json",
      storedFileId: null,
    });
    const noTargetLocales = createProjectFileRecord({
      sourcePath: "marketing/home.json",
      storedFileId: "file_home_json",
    });

    for (const file of [unsupportedFile, missingStoredFile]) {
      const { result } = renderProjectFileActions({ file });

      expect(result.current.isNativeFile).toBe(true);
      expect(result.current.canTranslateWithAgent).toBe(false);
      expect(result.current.translateDisabledTitle).toBe(
        "Upload a supported file and add target languages in project settings to translate with agent.",
      );
    }

    const { result } = renderProjectFileActions({
      file: noTargetLocales,
      projectTargetLocales: [],
    });

    expect(result.current.canTranslateWithAgent).toBe(false);
    expect(result.current.translateDisabledTitle).toBe(
      "Upload a supported file and add target languages in project settings to translate with agent.",
    );
  });

  it("enables agent translation for native image source files", () => {
    const { result } = renderProjectFileActions({
      file: createProjectFileRecord({
        sourcePath: "marketing/hero.png",
        storedFileId: "file_hero_png",
      }),
    });

    expect(result.current.isNativeFile).toBe(true);
    expect(result.current.canTranslateWithAgent).toBe(true);
    expect(result.current.translateDisabledTitle).toBeUndefined();
  });
});

describe("canUseTranslationAsSource", () => {
  it("allows only Word, Excel, JSON and HTML files in projects that store their own files", () => {
    const wordFile = createProjectFileRecord({ sourcePath: "docs/brief.docx" });
    const file = (sourcePath: string) => createProjectFileRecord({ sourcePath });

    expect(canUseTranslationAsSource("project_website", wordFile)).toBe(true);
    expect(canUseTranslationAsSource("project_website", file("docs/sheet.xlsx"))).toBe(true);
    expect(canUseTranslationAsSource("project_website", file("docs/sheet.xls"))).toBe(true);
    expect(canUseTranslationAsSource("project_website", createProjectFileRecord())).toBe(true);
    expect(canUseTranslationAsSource("project_website", file("site/index.html"))).toBe(true);
    expect(canUseTranslationAsSource("project_website", file("locales/en.yaml"))).toBe(false);
    expect(canUseTranslationAsSource("project_website", file("docs/deck.pptx"))).toBe(false);
    expect(canUseTranslationAsSource("ext:crowdin:42", wordFile)).toBe(false);
    expect(
      canUseTranslationAsSource("project_website", {
        ...providerProjectFilesFixture[0]!,
        sourcePath: "crowdin/brief.docx",
      }),
    ).toBe(false);
  });

  it("is not offered for a file the repository sync brings in", () => {
    const synced = createProjectFileRecord({
      sourcePath: "locales/zh-CN.json",
      metadata: { uploadSurface: "content_sync" },
    });

    expect(canUseTranslationAsSource("project_website", synced)).toBe(false);
  });

  it("is offered only on the default branch, which sends read from", () => {
    const wordFile = createProjectFileRecord({ sourcePath: "docs/brief.docx" });

    expect(canUseTranslationAsSource("project_website", wordFile, "main")).toBe(true);
    expect(canUseTranslationAsSource("project_website", wordFile, "")).toBe(true);
    expect(canUseTranslationAsSource("project_website", wordFile, "release/2.0")).toBe(false);
  });
});

describe("delete file capability", () => {
  const intl = createIntl({ locale: "en", messages: {} });
  const capabilitiesFor = (
    file: Parameters<typeof buildProjectFileActionCapabilities>[0]["file"],
    projectId = "project_website",
  ) =>
    buildProjectFileActionCapabilities({
      organizationSlug: "acme",
      projectId,
      file,
      highlightLocale: null,
      projectTargetLocales: ["fr-FR"],
      intl,
    });

  it("lets files uploaded to this workspace be deleted", () => {
    const capabilities = capabilitiesFor(
      createProjectFileRecord({ metadata: { uploadSurface: "files_page" } }),
    );

    expect(capabilities.showDeleteFile).toBe(true);
    expect(capabilities.canDeleteFile).toBe(true);
    expect(capabilities.deleteDisabledTitle).toBeUndefined();
  });

  it("shows delete as unavailable, with a reason, for repository-synced files", () => {
    for (const uploadSurface of ["content_sync", "gitlab_content_sync"]) {
      const capabilities = capabilitiesFor(
        createProjectFileRecord({ metadata: { uploadSurface } }),
      );

      expect(capabilities.showDeleteFile).toBe(true);
      expect(capabilities.canDeleteFile).toBe(false);
      expect(capabilities.deleteDisabledTitle).toMatch(/connected repository/);
    }
  });

  it("leaves delete out for connected TMS files", () => {
    const capabilities = capabilitiesFor(providerProjectFilesFixture[0]!, "ext:crowdin:42");

    expect(capabilities.showDeleteFile).toBe(false);
    expect(capabilities.canDeleteFile).toBe(false);
  });
});
