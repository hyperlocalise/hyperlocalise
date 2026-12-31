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
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { ProjectFileContentEditorSegment } from "@/api/routes/project/project.schema";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { ContentEditorFailures } from "@/packages/content-editor/showing-failures/failures";

const mocks = vi.hoisted(() => ({ collect: vi.fn(), copyWhenReady: vi.fn() }));
vi.mock("./content-editor-filtered-export-collect", () => ({
  collectCatFilteredExportRows: mocks.collect,
}));
vi.mock("@/components/ui/use-copy", () => ({ copyWhenReady: mocks.copyWhenReady }));

import { useCopyWholeTranslation } from "./use-copy-whole-translation";

const rows = (...targets: string[]) =>
  targets.map((targetText, index) => ({
    key: `key.${index}`,
    sourceText: `Source ${index}`,
    targetText,
    sourceLocale: "en",
    targetLocale: "fr",
  }));

const wrapper = ({ children }: { children: ReactNode }) => (
  <IntlProvider locale="en" onError={() => {}}>
    {children}
  </IntlProvider>
);

function setUp() {
  const failures = new ContentEditorFailures();
  failures.addPlace();
  failures.results.addPlace();
  const { result } = renderHook(
    () =>
      useCopyWholeTranslation({
        failures,
        goSvcClient: {} as GoSvcClient,
        organizationSlug: "acme",
        projectId: "project_1",
        sourcePath: "en.json",
        targetLocale: "fr",
        sourceLocale: "en",
        batchNativeTargets: true,
        branch: "release",
      }),
    { wrapper },
  );
  return { failures, result, copy: (unsaved = 0) => act(() => result.current.copy(unsaved)) };
}

beforeEach(() => {
  mocks.collect.mockReset();
  mocks.copyWhenReady.mockReset().mockImplementation(async (text: Promise<string>) => {
    await text;
    return true;
  });
});

describe("useCopyWholeTranslation", () => {
  it("copies every translation of the branch, whatever the list is filtered by", async () => {
    mocks.collect.mockResolvedValue({ kind: "ok", rows: rows("Un", "Deux"), truncated: false });
    const { copy, failures, result } = setUp();
    await copy();

    await expect(mocks.copyWhenReady.mock.calls[0]![0]).resolves.toBe("Un\nDeux");
    expect(mocks.collect).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ search: "", queueFilter: "all", branch: "release" }),
    );
    expect(failures.results.onPage).toMatchObject({
      title: "Copied 2 translations in French",
      detail: undefined,
      reasons: [],
    });
    expect(result.current.progress).toBeNull();
  });

  it("leaves out hidden strings, images and videos", async () => {
    mocks.collect.mockResolvedValue({ kind: "ok", rows: rows("Un"), truncated: false });
    await setUp().copy();

    const { includeSegment } = mocks.collect.mock.calls[0]![0] as {
      includeSegment: (segment: Partial<ProjectFileContentEditorSegment>) => boolean;
    };
    expect(includeSegment({})).toBe(true);
    expect(includeSegment({ contentKind: "text" })).toBe(true);
    expect(includeSegment({ isHidden: true })).toBe(false);
    expect(includeSegment({ contentKind: "image_file" })).toBe(false);
  });

  it("says what is not in the text", async () => {
    mocks.collect.mockResolvedValue({ kind: "ok", rows: rows("Un", "", ""), truncated: true });
    const { copy, failures } = setUp();
    await copy(1);

    expect(failures.results.onPage).toMatchObject({
      title: "Copied 1 translation in French",
      detail: "2 strings without a translation were left out.",
      reasons: [
        "Only the first 3 strings were read. Download the file to get the rest.",
        "1 edit that isn't saved yet was left out.",
      ],
    });
  });

  it("copies nothing when nothing is translated", async () => {
    mocks.collect.mockResolvedValue({ kind: "ok", rows: rows(""), truncated: false });
    const { copy, failures } = setUp();
    await copy();

    expect(JSON.stringify(failures.results.onPage)).toContain(
      "There is no saved translation in French to copy yet.",
    );
    expect(failures.page).toBeNull();
  });

  it("offers a button when the browser wants another click", async () => {
    mocks.collect.mockResolvedValue({ kind: "ok", rows: rows("Un"), truncated: false });
    mocks.copyWhenReady.mockResolvedValueOnce(false);
    const { copy, failures } = setUp();
    await copy();

    const { action } = failures.results.onPage!;
    expect(action).toMatchObject({ label: "Copy" });
    await act(async () => action!.onClick());
    expect(mocks.collect).toHaveBeenCalledOnce();
    await expect(mocks.copyWhenReady.mock.calls[1]![0]).resolves.toBe("Un");
    expect(failures.results.onPage).toMatchObject({ title: "Copied 1 translation in French" });
  });

  it("says why it failed", async () => {
    mocks.collect.mockRejectedValue(new Error("offline"));
    const { copy, failures, result } = setUp();
    await copy();

    expect(failures.page).toMatchObject({ title: "Couldn't copy the translation" });
    expect(failures.results.onPage).toBeUndefined();
    expect(result.current.progress).toBeNull();
  });
});
