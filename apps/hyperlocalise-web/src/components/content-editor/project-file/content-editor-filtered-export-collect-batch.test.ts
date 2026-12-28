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

import type {
  ProjectFileCatTargetRow,
  ProjectFileCatTargetsInput,
  ProjectFileContentEditorQueueFile,
  ProjectFileContentEditorSegment,
} from "@/api/routes/project/project.schema";

vi.mock("./project-file-content-editor-api", () => ({
  fetchProjectFileContentEditorQueuePage: vi.fn(),
}));

vi.mock("./use-content-editor-segment-target", () => ({
  fetchProjectFileContentEditorSegmentTarget: vi.fn(),
}));

import type { ContentEditorFormatMessageIntl } from "@/packages/strings/showing-messages/message-format-i18n";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";

import {
  collectCatFilteredExportRows,
  type ContentEditorFilteredExportCollectDeps,
} from "./content-editor-filtered-export-collect";

const intl = {
  formatMessage: ((descriptor: { defaultMessage?: string }) =>
    descriptor.defaultMessage ?? "") as ContentEditorFormatMessageIntl["formatMessage"],
};

const baseInput = {
  organizationSlug: "acme",
  projectId: "project_1",
  sourcePath: "locales/en.json",
  targetLocale: "vi",
  sourceLocale: "en",
  search: "",
  queueFilter: "all" as const,
  batchNativeTargets: true,
  goSvcClient: {} as GoSvcClient,
  intl,
};

function makeSegments(count: number): ProjectFileContentEditorSegment[] {
  return Array.from({ length: count }, (_, index) => ({
    externalStringId: `k${index}`,
    key: `key.${index}`,
    sourceText: `Source ${index}`,
    context: null,
    type: null,
  }));
}

/** A queue that serves `segments` in pages of the requested limit. */
function pagedQueue(segments: ProjectFileContentEditorSegment[]) {
  return vi.fn(
    async (input: {
      offset?: number;
      limit?: number;
    }): Promise<ProjectFileContentEditorQueueFile> => {
      const offset = input.offset ?? 0;
      const limit = input.limit ?? 100;
      const page = segments.slice(offset, offset + limit);
      return {
        sourcePath: baseInput.sourcePath,
        filename: "en.json",
        provider: null,
        targetLocale: baseInput.targetLocale,
        canEditTranslations: true,
        truncated: false,
        segments: page,
        pagination: {
          offset,
          limit,
          returnedCount: page.length,
          totalCount: segments.length,
          hasMore: offset + page.length < segments.length,
        },
      };
    },
  );
}

function batchReturning(
  targetFor: (externalStringId: string) => ProjectFileCatTargetRow["targets"][string],
) {
  return vi.fn(
    async (input: { body: ProjectFileCatTargetsInput }): Promise<ProjectFileCatTargetRow[]> =>
      input.body.segments.map((identity) => ({
        ...identity,
        targets: Object.fromEntries(
          input.body.targetLocales.map((locale) => [locale, targetFor(identity.externalStringId)]),
        ),
      })),
  );
}

function deps(overrides: Partial<ContentEditorFilteredExportCollectDeps>) {
  return {
    loadQueuePage: vi.fn(),
    loadSegmentTarget: vi.fn(async () => null),
    loadTargetBatch: vi.fn(async () => []),
    ...overrides,
  } as unknown as ContentEditorFilteredExportCollectDeps;
}

describe("collectCatFilteredExportRows with batched native targets", () => {
  it.each([
    { rows: 500, queuePages: 5, targetBatches: 10 },
    { rows: 5_000, queuePages: 50, targetBatches: 100 },
  ])(
    "exports $rows rows with $queuePages queue pages and $targetBatches target batches",
    async ({ rows, queuePages, targetBatches }) => {
      const loadQueuePage = pagedQueue(makeSegments(rows));
      const loadTargetBatch = batchReturning((id) => ({ text: `t:${id}` }) as never);
      const loadSegmentTarget = vi.fn(async () => null);

      const result = await collectCatFilteredExportRows(
        baseInput,
        deps({ loadQueuePage, loadTargetBatch, loadSegmentTarget } as never),
      );

      expect(result.kind).toBe("ok");
      if (result.kind !== "ok") return;
      expect(result.rows).toHaveLength(rows);
      expect(result.truncated).toBe(false);
      expect(loadQueuePage).toHaveBeenCalledTimes(queuePages);
      expect(loadTargetBatch).toHaveBeenCalledTimes(targetBatches);
      expect(loadSegmentTarget).not.toHaveBeenCalled();
    },
  );

  it("keeps queue order, origin and inline tags, and reads one locale per batch", async () => {
    const segments = makeSegments(3);
    segments[1] = { ...segments[1]!, inlineTags: { "1": "<b>" } };
    const loadTargetBatch = batchReturning((id) =>
      id === "k2" ? null : ({ text: `t:${id}`, origin: "machine" } as never),
    );

    const result = await collectCatFilteredExportRows(
      baseInput,
      deps({ loadQueuePage: pagedQueue(segments), loadTargetBatch } as never),
    );

    expect(result).toMatchObject({
      kind: "ok",
      rows: [
        { key: "key.0", targetText: "t:k0", origin: "machine" },
        { key: "key.1", targetText: "t:k1", origin: "machine", inlineTags: { "1": "<b>" } },
        { key: "key.2", targetText: "" },
      ],
    });
    expect(loadTargetBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          segments: [
            { sourcePath: "locales/en.json", externalStringId: "k0" },
            { sourcePath: "locales/en.json", externalStringId: "k1" },
            { sourcePath: "locales/en.json", externalStringId: "k2" },
          ],
          targetLocales: ["vi"],
        },
      }),
    );
  });

  it("matches targets by source path when files share a string id", async () => {
    const segments: ProjectFileContentEditorSegment[] = [
      { ...makeSegments(1)[0]!, sourcePath: "a.json" },
      { ...makeSegments(1)[0]!, key: "other", sourcePath: "b.json" },
    ];
    const loadTargetBatch = vi.fn(async (input: { body: ProjectFileCatTargetsInput }) =>
      input.body.segments.map((identity) => ({
        ...identity,
        targets: { vi: { text: `t:${identity.sourcePath}` } },
      })),
    );

    const result = await collectCatFilteredExportRows(
      { ...baseInput, sourcePath: "*" },
      deps({ loadQueuePage: pagedQueue(segments), loadTargetBatch } as never),
    );

    expect(result).toMatchObject({
      kind: "ok",
      rows: [
        { sourcePath: "a.json", targetText: "t:a.json" },
        { sourcePath: "b.json", targetText: "t:b.json" },
      ],
    });
  });

  it("reads connected-resource segments one at a time and batches the rest", async () => {
    const segments = makeSegments(2);
    segments[0] = { ...segments[0]!, externalResourceId: "res_1", resourceType: "file" };
    const loadTargetBatch = batchReturning(() => ({ text: "batched" }) as never);
    const loadSegmentTarget = vi.fn(async () => ({ text: "single" }));

    const result = await collectCatFilteredExportRows(
      baseInput,
      deps({ loadQueuePage: pagedQueue(segments), loadTargetBatch, loadSegmentTarget } as never),
    );

    expect(result).toMatchObject({
      kind: "ok",
      rows: [{ targetText: "single" }, { targetText: "batched" }],
    });
    expect(loadSegmentTarget).toHaveBeenCalledTimes(1);
    expect(loadSegmentTarget).toHaveBeenCalledWith(
      expect.objectContaining({ externalStringId: "k0", externalResourceId: "res_1" }),
    );
    expect(loadTargetBatch).toHaveBeenCalledTimes(1);
  });

  it("falls back to one read per segment when go-svc defers the project", async () => {
    const loadTargetBatch = vi.fn(async () => null);
    const loadSegmentTarget = vi.fn(async () => ({ text: "from app" }));

    const result = await collectCatFilteredExportRows(
      baseInput,
      deps({
        loadQueuePage: pagedQueue(makeSegments(3)),
        loadTargetBatch,
        loadSegmentTarget,
      } as never),
    );

    expect(result).toMatchObject({
      kind: "ok",
      rows: [{ targetText: "from app" }, { targetText: "from app" }, { targetText: "from app" }],
    });
    expect(loadSegmentTarget).toHaveBeenCalledTimes(3);
  });

  it("does not batch when the project is not native", async () => {
    const loadTargetBatch = vi.fn(async () => []);
    const loadSegmentTarget = vi.fn(async () => null);

    await collectCatFilteredExportRows(
      { ...baseInput, batchNativeTargets: false },
      deps({
        loadQueuePage: pagedQueue(makeSegments(2)),
        loadTargetBatch,
        loadSegmentTarget,
      } as never),
    );

    expect(loadTargetBatch).not.toHaveBeenCalled();
    expect(loadSegmentTarget).toHaveBeenCalledTimes(2);
  });

  it("reads the strings of the branch it is given", async () => {
    const loadQueuePage = pagedQueue(makeSegments(1));

    await collectCatFilteredExportRows(
      { ...baseInput, branch: "release" },
      deps({ loadQueuePage } as never),
    );

    expect(loadQueuePage).toHaveBeenCalledWith(expect.objectContaining({ branch: "release" }));
  });

  it("leaves out strings and says how far it got, page by page", async () => {
    const loadTargetBatch = batchReturning((id) => ({ text: `t:${id}` }) as never);
    // As go-svc does, a later page counts no further than its own end.
    const wholeQueue = pagedQueue(makeSegments(250));
    const loadQueuePage = vi.fn(async (input: { offset?: number; limit?: number }) => {
      const queue = await wholeQueue(input);
      const pagination = queue.pagination!;
      if (pagination.offset === 0) return queue;
      const totalCount = pagination.offset + pagination.returnedCount + 1;
      return { ...queue, pagination: { ...pagination, totalCount } };
    });
    const onProgress = vi.fn();

    const result = await collectCatFilteredExportRows(
      { ...baseInput, includeSegment: ({ key }) => key !== "key.1", onProgress },
      deps({ loadQueuePage, loadTargetBatch } as never),
    );

    expect(result.kind === "ok" && result.rows.map(({ key }) => key)).not.toContain("key.1");
    expect(result.kind === "ok" && result.rows).toHaveLength(249);
    expect(onProgress.mock.calls).toEqual([
      [100, 250],
      [200, 250],
      [250, 250],
    ]);
  });
});
