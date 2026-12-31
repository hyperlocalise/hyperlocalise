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

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vite-plus/test";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";

import { ContentEditorFailures } from "@/packages/content-editor/showing-failures/failures";
import {
  contentEditorApiTestContext,
  createCatComment,
  createCatFileResponse,
  createCatProviderMeta,
  createCatSegment,
  createCatTranslation,
  errorResponse,
  jsonResponse,
} from "@/components/content-editor/shared/content-editor-api.fixture";
import { ContentEditorRefusedSaves } from "@/packages/content-editor/working-together/refused-saves";
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { ContentEditorSessionExpiredError } from "@/components/content-editor/shared/content-editor-session-expired-error";
import { ContentEditorStaleTranslationError } from "@/components/content-editor/shared/content-editor-stale-translation-error";

const {
  contentEditorTranslationsPostMock,
  contentEditorTranslationsReportingCapturePostMock,
  contentEditorCommentsProductUsageCapturePostMock,
  contentEditorCommentsPostMock,
  contentEditorCommentResolvePatchMock,
  contentEditorStringsHiddenPostMock,
  contentEditorStringsLockedPostMock,
  contentEditorImagesRegeneratePostMock,
  contentEditorImagesUploadPostMock,
  invalidateSegmentTargetMock,
  syncSegmentTargetAfterSaveMock,
  invalidateSegmentCommentsMock,
} = vi.hoisted(() => ({
  contentEditorTranslationsPostMock: vi.fn(),
  contentEditorTranslationsReportingCapturePostMock: vi.fn().mockResolvedValue({ status: 204 }),
  contentEditorCommentsProductUsageCapturePostMock: vi.fn().mockResolvedValue({ status: 204 }),
  contentEditorCommentsPostMock: vi.fn(),
  contentEditorCommentResolvePatchMock: vi.fn(),
  contentEditorStringsHiddenPostMock: vi.fn(),
  contentEditorStringsLockedPostMock: vi.fn(),
  contentEditorImagesRegeneratePostMock: vi.fn(),
  contentEditorImagesUploadPostMock: vi.fn(),
  invalidateSegmentTargetMock: vi.fn(),
  syncSegmentTargetAfterSaveMock: vi.fn(),
  invalidateSegmentCommentsMock: vi.fn(),
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: {
            ":projectId": {
              files: {
                detail: {
                  cat: {
                    translations: {
                      $post: (...args: unknown[]) => contentEditorTranslationsPostMock(...args),
                      "reporting-capture": {
                        $post: (...args: unknown[]) =>
                          contentEditorTranslationsReportingCapturePostMock(...args),
                      },
                    },
                    strings: {
                      hidden: {
                        $post: (...args: unknown[]) => contentEditorStringsHiddenPostMock(...args),
                      },
                      locked: {
                        $post: (...args: unknown[]) => contentEditorStringsLockedPostMock(...args),
                      },
                    },
                    images: {
                      upload: {
                        $post: (...args: unknown[]) => contentEditorImagesUploadPostMock(...args),
                      },
                      regenerate: {
                        $post: (...args: unknown[]) =>
                          contentEditorImagesRegeneratePostMock(...args),
                      },
                    },
                    comments: {
                      $post: (...args: unknown[]) => contentEditorCommentsPostMock(...args),
                      "product-usage-capture": {
                        $post: (...args: unknown[]) =>
                          contentEditorCommentsProductUsageCapturePostMock(...args),
                      },
                      ":commentId": {
                        resolve: {
                          $patch: (...args: unknown[]) =>
                            contentEditorCommentResolvePatchMock(...args),
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
}));

const toastErrorMock = vi.hoisted(() => vi.fn());
vi.mock("sonner", async (importOriginal) => {
  const actual = await importOriginal<typeof import("sonner")>();
  return {
    ...actual,
    toast: Object.assign(actual.toast, { error: toastErrorMock }),
  };
});

vi.mock("./use-content-editor-segment-target", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-content-editor-segment-target")>()),
  useInvalidateCatSegmentTarget: () => invalidateSegmentTargetMock,
  useSyncCatSegmentTargetAfterSave: () => syncSegmentTargetAfterSaveMock,
}));

vi.mock("./use-content-editor-segment-comments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-content-editor-segment-comments")>()),
  useInvalidateCatSegmentComments: () => invalidateSegmentCommentsMock,
}));

import { ContentEditorStaleFileError } from "@/packages/content-editor/working-together/file-save";
import { RejectReason } from "@/lib/harmonia/gen/harmonia/v1/mutation_pb";
import {
  ContentEditorRejectedSaveError,
  ContentEditorUnansweredSaveError,
  type ContentEditorLiveSync,
} from "./live-sync/content-editor-live-sync";
import { projectFileCatSegmentCommentsQueryKey } from "./content-editor-segment-comments-key";
import { useContentEditorMutations } from "./use-content-editor-mutations";
import { projectFileCatSegmentTargetQueryKey } from "./content-editor-segment-target-key";
import type { ContentEditorQueueRowSync } from "./queue-sync/content-editor-queue-sync";
import type { ContentEditorRowMutation } from "./queue-sync/content-editor-row-mutation";

type FakeRowMutation = {
  mutation: ContentEditorRowMutation;
  confirm: Mock<(confirmed?: ContentEditorRowMutation) => void>;
  reject: Mock<() => void>;
};

/** A stand-in for the open queue that records what the mutations ask of it. */
function createQueueSyncFake() {
  const rowMutations: FakeRowMutation[] = [];
  const sync = {
    beginRowMutation: vi.fn((mutation: ContentEditorRowMutation) => {
      const entry: FakeRowMutation = { mutation, confirm: vi.fn(), reject: vi.fn() };
      rowMutations.push(entry);
      return { confirm: entry.confirm, reject: entry.reject };
    }),
    noteRowsChanged: vi.fn(),
    refreshRows: vi.fn<(segmentIds: readonly string[]) => Promise<void>>(() => Promise.resolve()),
    refreshAfterUnknownChanges: vi.fn(() => Promise.resolve()),
    dropInactiveLists: vi.fn(),
  } satisfies ContentEditorQueueRowSync;
  return { sync, rowMutations };
}

let queueSyncFake = createQueueSyncFake();
const onTranslationSaved = vi.fn();

beforeEach(() => {
  queueSyncFake = createQueueSyncFake();
});

syncSegmentTargetAfterSaveMock.mockResolvedValue(undefined);

function createMutationTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function renderCatMutations(
  contentEditorFile = createCatFileResponse().contentEditorFile,
  goSvcClient?: GoSvcClient,
  queryClient?: QueryClient,
  branch?: string | null,
  groupScope?: { sourcePath: string } | null,
  liveSync?: ContentEditorLiveSync,
  refusedSaves?: ContentEditorRefusedSaves,
) {
  return renderHook(
    () =>
      useContentEditorMutations({
        ...contentEditorApiTestContext,
        contentEditorFile,
        failures: new ContentEditorFailures(),
        queueSync: queueSyncFake.sync,
        onTranslationSaved,
        goSvcClient,
        branch,
        groupScope,
        liveSync,
        refusedSaves,
      }),
    {
      wrapper: ({ children }) => (
        <ContentEditorTestProviders queryClient={queryClient}>
          {children}
        </ContentEditorTestProviders>
      ),
    },
  );
}

function expectFileMetadataInvalidated(invalidateQueries: { mock: { calls: unknown[][] } }) {
  expect(invalidateQueries).toHaveBeenCalledWith({
    queryKey: [
      "project-files",
      contentEditorApiTestContext.organizationSlug,
      contentEditorApiTestContext.projectId,
    ],
  });
  expect(invalidateQueries).toHaveBeenCalledWith({
    queryKey: [
      "project-file-progress",
      contentEditorApiTestContext.organizationSlug,
      contentEditorApiTestContext.projectId,
    ],
  });
  expect(invalidateQueries).toHaveBeenCalledWith({
    queryKey: [
      "project-hidden-files",
      contentEditorApiTestContext.organizationSlug,
      contentEditorApiTestContext.projectId,
    ],
  });
}

afterEach(() => {
  vi.clearAllMocks();
  syncSegmentTargetAfterSaveMock.mockResolvedValue(undefined);
});

describe("useContentEditorMutations", () => {
  it("keeps a save made offline until the network is back, without live sync", async () => {
    const translation = createCatTranslation({});
    contentEditorTranslationsPostMock.mockResolvedValue(jsonResponse({ translation }));
    const { result } = renderCatMutations();
    onlineManager.setOnline(false);
    try {
      let saved: Promise<unknown> | undefined;
      act(() => {
        saved = result.current.saveTranslation({ externalStringId: "segment-1", text: "Bonjour" });
      });
      await waitFor(() => expect(result.current.saveMutation.isPaused).toBe(true));
      expect(contentEditorTranslationsPostMock).not.toHaveBeenCalled();
      await act(async () => {
        onlineManager.setOnline(true);
        expect(await saved).toEqual(translation);
      });
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("saves translations and notes the saved row without reading the queue again", async () => {
    const translation = createCatTranslation({ isApproved: true });
    contentEditorTranslationsPostMock.mockResolvedValue(jsonResponse({ translation }));

    const { result } = renderCatMutations();

    await act(async () => {
      const saved = await result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Bonjour",
        approve: true,
      });
      expect(saved).toEqual(translation);
    });

    expect(contentEditorTranslationsPostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          externalStringId: "segment-1",
          externalResourceId: "crowdin-file",
          text: "Bonjour",
          approve: true,
        }),
      }),
    );
    expect(onTranslationSaved).toHaveBeenCalledWith("segment-1", "Bonjour", true);
    expect(queueSyncFake.sync.noteRowsChanged).toHaveBeenCalledWith(["segment-1"]);
    // A cached Approved list nothing shows would miss the row: it is dropped, to read it again.
    expect(queueSyncFake.sync.dropInactiveLists).toHaveBeenCalledTimes(1);
    expect(queueSyncFake.sync.refreshRows).not.toHaveBeenCalled();
    expect(queueSyncFake.sync.refreshAfterUnknownChanges).not.toHaveBeenCalled();
    // A row outside a grouped list has no summary to settle.
    expect(queueSyncFake.sync.beginRowMutation).not.toHaveBeenCalled();
    expect(syncSegmentTargetAfterSaveMock).toHaveBeenCalledWith(
      expect.objectContaining({
        externalStringId: "segment-1",
        targetLocale: "fr",
      }),
      translation,
    );
  });

  it("refreshes the saved string's QA history in the saved language", async () => {
    contentEditorTranslationsPostMock.mockResolvedValue(
      jsonResponse({ translation: createCatTranslation() }),
    );
    const queryClient = createMutationTestQueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderCatMutations(undefined, undefined, queryClient);

    await act(async () => {
      await result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Hallo",
        targetLocale: "de",
      });
    });

    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: [
        "cat-qa-segment-history",
        contentEditorApiTestContext.organizationSlug,
        contentEditorApiTestContext.projectId,
        "segment-1",
        "de",
      ],
    });
  });

  it("saves an inline cell to its language and only reconciles that target cache", async () => {
    const translation = createCatTranslation();
    contentEditorTranslationsPostMock.mockResolvedValue(jsonResponse({ translation }));
    const { result } = renderCatMutations();
    await act(async () => {
      await result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Hallo",
        targetLocale: "de",
        deferQueueRefresh: true,
      });
    });
    expect(contentEditorTranslationsPostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({ targetLocale: "de", text: "Hallo" }),
      }),
    );
    expect(syncSegmentTargetAfterSaveMock).toHaveBeenCalledWith(
      expect.objectContaining({ targetLocale: "de" }),
      translation,
    );
    expect(queueSyncFake.sync.refreshRows).not.toHaveBeenCalled();
  });

  it("saves native translations through go-svc", async () => {
    const translation = createCatTranslation({ isApproved: true });
    const saveTranslation = vi.fn().mockResolvedValue({ translation });
    const goSvcClient = { cat: { saveTranslation } } as unknown as GoSvcClient;
    const { result } = renderCatMutations(
      createCatFileResponse({ provider: undefined }).contentEditorFile,
      goSvcClient,
    );

    await act(async () => {
      const saved = await result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Bonjour",
        approve: true,
      });
      expect(saved).toEqual(translation);
    });

    expect(saveTranslation).toHaveBeenCalledWith(
      "acme",
      "project_1",
      expect.objectContaining({
        externalStringId: "segment-1",
        sourcePath: contentEditorApiTestContext.sourcePath,
        text: "Bonjour",
        approve: true,
      }),
      {},
    );
    expect(contentEditorTranslationsReportingCapturePostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          externalStringId: "segment-1",
          text: "Bonjour",
          approve: true,
        }),
      }),
    );
    expect(contentEditorTranslationsPostMock).not.toHaveBeenCalled();
  });

  it("sends the version of the translation the editor loaded, and refreshes it when stale", async () => {
    const queryClient = new QueryClient();
    const targetKey = projectFileCatSegmentTargetQueryKey({
      ...contentEditorApiTestContext,
      externalStringId: "segment-1",
    });
    queryClient.setQueryData(targetKey, createCatTranslation({ text: "Bonjour", version: 3 }));
    const saveTranslation = vi
      .fn()
      .mockResolvedValueOnce({ translation: createCatTranslation({ version: 4 }) })
      .mockRejectedValueOnce(
        new GoSvcClientError({ code: "stale_base", message: "Translation changed", status: 409 }),
      );
    const goSvcClient = { cat: { saveTranslation } } as unknown as GoSvcClient;
    const { result } = renderCatMutations(
      createCatFileResponse({ provider: undefined }).contentEditorFile,
      goSvcClient,
      queryClient,
    );

    await act(async () => {
      await result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Salut",
        approve: true,
      });
    });
    expect(saveTranslation).toHaveBeenLastCalledWith(
      "acme",
      "project_1",
      expect.objectContaining({ text: "Salut", baseVersion: 3 }),
      {},
    );

    // The save's answer becomes the new base (the real sync writes it to the cache), and a
    // refusal shows the other person's text.
    queryClient.setQueryData(targetKey, createCatTranslation({ text: "Salut", version: 4 }));
    await act(async () => {
      await expect(
        result.current.saveTranslation({ externalStringId: "segment-1", text: "Coucou" }),
      ).rejects.toBeInstanceOf(ContentEditorStaleTranslationError);
    });
    expect(saveTranslation).toHaveBeenLastCalledWith(
      "acme",
      "project_1",
      expect.objectContaining({ text: "Coucou", baseVersion: 4 }),
      {},
    );
    expect(invalidateSegmentTargetMock).toHaveBeenCalledWith(
      expect.objectContaining({ externalStringId: "segment-1", targetLocale: "fr" }),
      { evenIfLive: true },
    );
    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).toHaveBeenCalledWith(
      "Couldn't save the translation",
      expect.objectContaining({
        description: expect.stringContaining(
          "Someone changed this translation after you opened it.",
        ),
      }),
    );
  });

  it("sends the source the person translated, and asks about a newer one", async () => {
    const queryClient = new QueryClient();
    const saveTranslation = vi
      .fn()
      .mockRejectedValueOnce(
        new GoSvcClientError({
          code: "source_changed",
          message: "Source changed",
          status: 409,
          details: { sourceText: "Price list" },
        }),
      )
      .mockResolvedValue({ translation: createCatTranslation() });
    queueSyncFake.sync.refreshRows.mockResolvedValue(undefined);
    const refusedSaves = new ContentEditorRefusedSaves();
    let listed = "Pricing";
    refusedSaves.attachDrafts({
      isDirty: () => true,
      subscribe: () => () => undefined,
      unsavedText: () => "Coucou",
      sourceText: () => listed,
    });
    const cell = {
      sourcePath: contentEditorApiTestContext.sourcePath,
      targetLocale: "fr",
      segmentId: "segment-1",
    };
    const { typedOver } = refusedSaves.conflicts;
    typedOver.follow([cell]);
    // The list read a newer source, which must not pass for the one they translated.
    listed = "Prices";
    const { result } = renderCatMutations(
      createCatFileResponse({ provider: undefined }).contentEditorFile,
      { cat: { saveTranslation } } as unknown as GoSvcClient,
      queryClient,
      undefined,
      undefined,
      undefined,
      refusedSaves,
    );
    const save = () =>
      result.current.saveTranslation({ externalStringId: "segment-1", text: "Coucou" });

    await act(async () => {
      await expect(save()).rejects.toBeInstanceOf(ContentEditorStaleTranslationError);
    });
    expect(saveTranslation.mock.lastCall![2]).toMatchObject({ baseSourceText: "Pricing" });
    expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-1"]);
    const change = typedOver.changeOn(["segment-1"], "fr")!;
    expect(change).toMatchObject({ before: "Pricing", refused: { approve: false } });

    typedOver.accept(change);
    await act(async () => {
      await save();
    });
    expect(saveTranslation.mock.lastCall![2]).toMatchObject({ baseSourceText: "Prices" });
  });

  it("refuses a save over a text that was read under the person's own", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(
      projectFileCatSegmentTargetQueryKey({
        ...contentEditorApiTestContext,
        externalStringId: "segment-1",
      }),
      createCatTranslation({ text: "Salut", version: 4 }),
    );
    const saveTranslation = vi.fn();
    const refusedSaves = new ContentEditorRefusedSaves();
    refusedSaves.attachDrafts({
      isDirty: () => true,
      subscribe: () => () => undefined,
      unsavedText: () => "Coucou",
      typedOverText: () => "Bonjour",
    });
    const { result } = renderCatMutations(
      createCatFileResponse({ provider: undefined }).contentEditorFile,
      { cat: { saveTranslation } } as unknown as GoSvcClient,
      queryClient,
      undefined,
      undefined,
      undefined,
      refusedSaves,
    );
    await act(async () => {
      await expect(
        result.current.saveTranslation({ externalStringId: "segment-1", text: "Coucou" }),
      ).rejects.toBeInstanceOf(ContentEditorStaleTranslationError);
    });
    expect(saveTranslation).not.toHaveBeenCalled();
    expect(refusedSaves.conflicts.noticeOn(["segment-1"], "fr")).toMatchObject({ theirs: "Salut" });
  });

  it("sends the text a TMS string showed, and refreshes it when the TMS has another", async () => {
    const queryClient = new QueryClient();
    const { result } = renderCatMutations(undefined, undefined, queryClient);
    const targetKey = projectFileCatSegmentTargetQueryKey({
      ...contentEditorApiTestContext,
      externalResourceId: createCatFileResponse().contentEditorFile.provider?.externalResourceId,
      resourceType: createCatFileResponse().contentEditorFile.provider?.resourceType,
      externalStringId: "segment-1",
    });
    const save = () =>
      result.current.saveTranslation({ externalStringId: "segment-1", text: "Coucou" });
    const sentBase = () => contentEditorTranslationsPostMock.mock.lastCall?.[0].json.baseText;
    contentEditorTranslationsPostMock.mockImplementation(async () =>
      jsonResponse({ translation: createCatTranslation({ text: "Coucou" }) }),
    );

    await act(async () => {
      await save();
    });
    expect(contentEditorTranslationsPostMock.mock.lastCall?.[0].json).not.toHaveProperty(
      "baseText",
    );
    queryClient.setQueryData(targetKey, null);
    await act(async () => {
      await save();
    });
    expect(sentBase()).toBe("");

    queryClient.setQueryData(targetKey, createCatTranslation({ text: "Bonjour" }));
    contentEditorTranslationsPostMock.mockImplementation(async () =>
      jsonResponse({ error: "stale_base", message: "Changed in Lokalise" }, 409),
    );
    await act(async () => {
      await expect(save()).rejects.toBeInstanceOf(ContentEditorStaleTranslationError);
    });
    expect(sentBase()).toBe("Bonjour");
    expect(invalidateSegmentTargetMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ externalStringId: "segment-1", targetLocale: "fr" }),
      { evenIfLive: true },
    );
    expect(toastErrorMock).toHaveBeenLastCalledWith(
      "Couldn't save the translation",
      expect.objectContaining({
        description: expect.stringContaining(
          "Someone changed this translation after you opened it.",
        ),
      }),
    );
  });

  it("asks the person to sign in again when the session has ended, in a new tab", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const saveTranslation = vi
      .fn()
      .mockRejectedValue(
        new GoSvcClientError({ code: "unauthorized", message: "Unauthorized", status: 401 }),
      );
    const goSvcClient = { cat: { saveTranslation } } as unknown as GoSvcClient;
    const { result } = renderCatMutations(
      createCatFileResponse({ provider: undefined }).contentEditorFile,
      goSvcClient,
      new QueryClient(),
    );

    await act(async () => {
      await expect(
        result.current.saveTranslation({ externalStringId: "segment-1", text: "Salut" }),
      ).rejects.toBeInstanceOf(ContentEditorSessionExpiredError);
    });

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    const [message, options] = toastErrorMock.mock.calls[0]!;
    expect(message).toContain("Your session has ended");
    expect(options).toMatchObject({
      duration: Number.POSITIVE_INFINITY,
      action: { label: "Sign in" },
    });
    options.action.onClick();
    expect(open).toHaveBeenCalledWith(
      expect.stringMatching(/^\/auth\/sign-in\?returnTo=/),
      "_blank",
      "noopener",
    );
    open.mockRestore();
  });

  it("sends the open version branch on native translation saves", async () => {
    const translation = createCatTranslation();
    const saveTranslation = vi.fn().mockResolvedValue({ translation });
    const goSvcClient = { cat: { saveTranslation } } as unknown as GoSvcClient;
    const { result } = renderCatMutations(
      createCatFileResponse({ provider: undefined }).contentEditorFile,
      goSvcClient,
      undefined,
      "feature-checkout",
    );

    await act(async () => {
      await result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Bonjour",
      });
    });

    expect(saveTranslation).toHaveBeenCalledWith(
      "acme",
      "project_1",
      expect.objectContaining({
        externalStringId: "segment-1",
        text: "Bonjour",
      }),
      { query: { branch: "feature-checkout" } },
    );
  });

  it("sends the open version branch on image regeneration", async () => {
    contentEditorImagesRegeneratePostMock.mockImplementation(() =>
      jsonResponse({
        imageVariant: {
          id: "variant_1",
          status: "needs_review",
          storedFileId: "file_1",
          targetAssetUrl: "/api/orgs/acme/projects/project_1/assets/file_1",
        },
      }),
    );
    const { result } = renderCatMutations(
      createCatFileResponse({ provider: undefined }).contentEditorFile,
      undefined,
      undefined,
      "feature-checkout",
    );

    await act(async () => {
      await result.current.regenerateImage({
        externalStringId: "segment-1",
      });
    });

    expect(contentEditorImagesRegeneratePostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        query: { branch: "feature-checkout" },
        json: expect.objectContaining({
          sourcePath: contentEditorApiTestContext.sourcePath,
          externalStringId: "segment-1",
        }),
      }),
      expect.anything(),
    );
  });

  it("sends back the version the reviewer saw, and shows the newer text when refused", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(
      projectFileCatSegmentTargetQueryKey({
        ...contentEditorApiTestContext,
        externalStringId: "segment-1",
      }),
      createCatTranslation({ text: "Bonjour", version: 3 }),
    );
    const sendBackTranslation = vi
      .fn()
      .mockRejectedValue(
        new GoSvcClientError({ code: "stale_base", message: "Translation changed", status: 409 }),
      );
    const { result } = renderCatMutations(
      createCatFileResponse({ provider: undefined }).contentEditorFile,
      { cat: { sendBackTranslation } } as unknown as GoSvcClient,
      queryClient,
    );

    await act(async () => {
      await expect(
        result.current.sendBack({ externalStringId: "segment-1", reason: "Too short" }),
      ).rejects.toThrow(/^Someone changed this translation/);
    });
    expect(sendBackTranslation).toHaveBeenCalledExactlyOnceWith(
      "acme",
      "project_1",
      "segment-1",
      expect.objectContaining({ reason: "Too short", baseVersion: 3 }),
      {},
    );
    expect(invalidateSegmentTargetMock).toHaveBeenCalledWith(
      expect.objectContaining({ externalStringId: "segment-1", targetLocale: "fr" }),
      { evenIfLive: true },
    );
    expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-1"]);
  });

  it("names the file a save started from, and reports the newer one when refused", async () => {
    contentEditorImagesUploadPostMock.mockResolvedValue(
      jsonResponse(
        {
          error: "stale_base",
          message: "File changed",
          details: { targetAssetUrl: "/api/orgs/acme/projects/p1/assets/theirs" },
        },
        409,
      ),
    );
    const { result } = renderCatMutations();

    let refused: unknown;
    await act(async () => {
      refused = await result.current
        .uploadImage({
          externalStringId: "segment-1",
          file: new File(["= Guide"], "guide.adoc"),
          baseFileId: "mine",
        })
        .catch((error: unknown) => error);
    });

    expect(contentEditorImagesUploadPostMock.mock.calls[0]?.[0]).toMatchObject({
      form: { baseFileId: "mine" },
    });
    expect(refused).toBeInstanceOf(ContentEditorStaleFileError);
    expect((refused as ContentEditorStaleFileError).staleFile).toEqual({
      theirsSrc: "/api/orgs/acme/projects/p1/assets/theirs",
    });
  });

  it("never reads the queue again for rapid inline saves", async () => {
    contentEditorTranslationsPostMock.mockImplementation(() =>
      Promise.resolve(jsonResponse({ translation: createCatTranslation() })),
    );
    const { result } = renderCatMutations();
    await act(async () => {
      await result.current.saveTranslation({ externalStringId: "segment-1", text: "first" });
      await result.current.saveTranslation({ externalStringId: "segment-1", text: "second" });
    });
    expect(queueSyncFake.sync.noteRowsChanged).toHaveBeenCalledTimes(2);
    expect(queueSyncFake.sync.refreshRows).not.toHaveBeenCalled();
  });

  it("finishes a saved write even while the saved target is reconciling", async () => {
    contentEditorTranslationsPostMock.mockResolvedValue(
      jsonResponse({ translation: createCatTranslation() }),
    );
    queueSyncFake.sync.refreshRows.mockImplementation(() => new Promise<void>(() => undefined));
    const { result } = renderCatMutations();
    await act(async () => {
      await result.current.saveTranslation({ externalStringId: "segment-1", text: "Bonjour" });
    });
    await waitFor(() => expect(result.current.isSaving).toBe(false));
  });

  describe("a repeated Word paragraph", () => {
    const sourceText =
      "\x1eHLOXPH_6F30_0\x1fProof of payment:\x1eHLOXPH_6330_1\x1f A screenshot of the transfer.";
    const text =
      "\x1eHLOXPH_6F30_0\x1fJustificatif de paiement :\x1eHLOXPH_6330_1\x1f Une capture du virement.";

    function renderOfficeSave(
      segment: { occurrenceCount?: number; repetitionCount?: number },
      groupScope: { sourcePath: string } | null,
    ) {
      const saveTranslation = vi.fn().mockResolvedValue({ translation: createCatTranslation() });
      const goSvcClient = { cat: { saveTranslation } } as unknown as GoSvcClient;
      const { result } = renderCatMutations(
        createCatFileResponse({
          provider: undefined,
          sourcePath: "help-center-faq.docx",
          filename: "help-center-faq.docx",
          segments: [
            createCatSegment({
              externalStringId: "paragraph-5",
              key: "word/document.xml#5",
              sourceText,
              ...segment,
            }),
          ],
        }).contentEditorFile,
        goSvcClient,
        undefined,
        undefined,
        groupScope,
      );
      return { result, saveTranslation };
    }

    // Merged, the paragraph is one row for its four copies: saving it writes every copy.
    it("saves to every copy in the file when merged", async () => {
      const { result, saveTranslation } = renderOfficeSave(
        { occurrenceCount: 4 },
        { sourcePath: "help-center-faq.docx" },
      );
      await act(async () => {
        await result.current.saveTranslation({ externalStringId: "paragraph-5", text });
      });
      expect(saveTranslation).toHaveBeenCalledWith(
        contentEditorApiTestContext.organizationSlug,
        contentEditorApiTestContext.projectId,
        expect.objectContaining({
          externalStringId: "paragraph-5",
          text,
          group: { sourcePath: "help-center-faq.docx" },
        }),
        expect.anything(),
      );
    });

    // Individual strings only mark the repetition; the save stays on the copy being edited,
    // even with a group scope at hand.
    it("saves one copy when strings are shown individually", async () => {
      const { result, saveTranslation } = renderOfficeSave(
        { repetitionCount: 4 },
        { sourcePath: "help-center-faq.docx" },
      );
      await act(async () => {
        await result.current.saveTranslation({ externalStringId: "paragraph-5", text });
      });
      expect(saveTranslation).toHaveBeenCalledTimes(1);
      expect(saveTranslation.mock.calls[0]![2]).not.toHaveProperty("group");
    });
  });

  it("waits for the variant's row to be read again after a grouped variant save", async () => {
    const saveTranslation = vi.fn().mockResolvedValue({ translation: createCatTranslation() });
    const goSvcClient = { cat: { saveTranslation } } as unknown as GoSvcClient;
    let finishRefresh!: () => void;
    queueSyncFake.sync.refreshRows.mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishRefresh = resolve)),
    );
    const { result } = renderCatMutations(
      createCatFileResponse({ provider: undefined }).contentEditorFile,
      goSvcClient,
      undefined,
      undefined,
      { sourcePath: contentEditorApiTestContext.sourcePath },
    );

    let settled = false;
    let save!: Promise<unknown>;
    act(() => {
      save = result.current
        .saveTranslation({
          externalStringId: "segment-1",
          text: "Bảng giá",
          variant: {
            sourcePath: contentEditorApiTestContext.sourcePath,
            occurrenceIds: ["segment-1", "segment-2"],
            seenTexts: ["Giá"],
            rowId: "segment-1",
          },
        })
        .then(() => {
          settled = true;
        });
    });
    await waitFor(() => expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-1"]));
    expect(settled).toBe(false);
    // Only the server knows the summary after a save to some of the occurrences.
    expect(queueSyncFake.sync.beginRowMutation).not.toHaveBeenCalled();

    await act(async () => {
      finishRefresh();
      await save;
    });
    expect(settled).toBe(true);
  });

  it("saves an All Files variant whose first occurrence is not the queue's row", async () => {
    const saveTranslation = vi.fn().mockResolvedValue({ translation: createCatTranslation() });
    const goSvcClient = { cat: { saveTranslation } } as unknown as GoSvcClient;
    const allFilesQueue = {
      ...createCatFileResponse({ provider: undefined }).contentEditorFile,
      sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
      segments: [
        createCatSegment({
          externalStringId: "segment-1",
          sourcePath: "locales/en.json",
          occurrenceCount: 2,
        }),
      ],
    };
    const { result } = renderHook(
      () =>
        useContentEditorMutations({
          ...contentEditorApiTestContext,
          sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
          contentEditorFile: allFilesQueue,
          failures: new ContentEditorFailures(),
          queueSync: queueSyncFake.sync,
          goSvcClient,
          groupScope: { sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH },
        }),
      { wrapper: ContentEditorTestProviders },
    );

    // segment-9 is another file's copy: the queue only holds segment-1, its row.
    await act(async () => {
      await result.current.saveTranslation({
        externalStringId: "segment-9",
        text: "Bảng giá",
        variant: {
          sourcePath: "locales/other.json",
          occurrenceIds: ["segment-9"],
          seenTexts: ["Giá"],
          rowId: "segment-1",
        },
      });
    });
    expect(saveTranslation).toHaveBeenCalledTimes(1);
    expect(saveTranslation.mock.calls[0]![2]).toMatchObject({
      sourcePath: "locales/other.json",
      externalStringId: "segment-9",
      group: { occurrenceIds: ["segment-9"], baseTexts: ["Giá"] },
    });
  });

  it("does not read the queue again for a write in a bulk operation", async () => {
    contentEditorTranslationsPostMock.mockResolvedValue(
      jsonResponse({ translation: createCatTranslation() }),
    );
    const { result } = renderCatMutations();
    await act(async () => {
      await result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Bonjour",
        deferQueueRefresh: true,
      });
    });
    expect(queueSyncFake.sync.refreshRows).not.toHaveBeenCalled();
    expect(queueSyncFake.sync.noteRowsChanged).toHaveBeenCalledWith(["segment-1"]);
  });

  it("surfaces API errors when saving translations fails", async () => {
    contentEditorTranslationsPostMock.mockResolvedValue(
      errorResponse("provider_write_failed", "Provider rejected the update.", 502),
    );

    const { result } = renderCatMutations();

    await expect(
      result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Bonjour",
      }),
    ).rejects.toThrow("Provider rejected the update.");
    expect(onTranslationSaved).not.toHaveBeenCalled();
    expect(queueSyncFake.sync.noteRowsChanged).not.toHaveBeenCalled();
  });

  it("still saves hidden segments that are not locked", async () => {
    const translation = createCatTranslation({ isApproved: false });
    contentEditorTranslationsPostMock.mockResolvedValue(jsonResponse({ translation }));

    const { result } = renderCatMutations({
      ...createCatFileResponse().contentEditorFile,
      segments: [createCatSegment({ isHidden: true })],
    });

    await act(async () => {
      await result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Bonjour",
      });
    });

    expect(contentEditorTranslationsPostMock).toHaveBeenCalled();
    expect(onTranslationSaved).toHaveBeenCalledWith("segment-1", "Bonjour", false);
  });

  it("blocks saving translations for locked segments", async () => {
    const { result } = renderCatMutations({
      ...createCatFileResponse().contentEditorFile,
      segments: [createCatSegment({ isLocked: true })],
    });

    await expect(
      result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Bonjour",
      }),
    ).rejects.toThrow("Locked strings can't be edited from the Content Editor.");
    expect(contentEditorTranslationsPostMock).not.toHaveBeenCalled();
    expect(onTranslationSaved).not.toHaveBeenCalled();
  });

  it("saves another language of a segment that is locked in the queue's language", async () => {
    contentEditorTranslationsPostMock.mockResolvedValue(
      jsonResponse({ translation: createCatTranslation({ isApproved: false }) }),
    );
    const { result } = renderCatMutations({
      ...createCatFileResponse().contentEditorFile,
      segments: [createCatSegment({ isLocked: true })],
    });

    await act(async () => {
      await result.current.saveTranslation({
        externalStringId: "segment-1",
        targetLocale: "it-IT",
        text: "Ciao",
      });
    });

    expect(contentEditorTranslationsPostMock).toHaveBeenCalled();
  });

  it("saves a selected segment whose All Files queue page was evicted", async () => {
    const translation = createCatTranslation();
    contentEditorTranslationsPostMock.mockResolvedValue(jsonResponse({ translation }));

    const allFilesQueue = {
      ...createCatFileResponse().contentEditorFile,
      sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
      provider: null,
      // The evicted page no longer carries segment-42.
      segments: [
        createCatSegment({ externalStringId: "segment-1", sourcePath: "locales/en.json" }),
      ],
    };
    const retainedSegmentIdentityRef = {
      current: (externalStringId: string) =>
        externalStringId === "segment-42" ? { sourcePath: "locales/de.json" } : undefined,
    };

    const { result } = renderHook(
      () =>
        useContentEditorMutations({
          ...contentEditorApiTestContext,
          sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
          contentEditorFile: allFilesQueue,
          retainedSegmentIdentityRef,
          failures: new ContentEditorFailures(),
          queueSync: queueSyncFake.sync,
        }),
      { wrapper: ContentEditorTestProviders },
    );

    await act(async () => {
      await result.current.saveTranslation({ externalStringId: "segment-42", text: "Hallo" });
    });

    expect(contentEditorTranslationsPostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          sourcePath: "locales/de.json",
          externalStringId: "segment-42",
          text: "Hallo",
        }),
      }),
    );
  });

  it("saves a string the All Files queue does not hold with the file it carries", async () => {
    const translation = createCatTranslation();
    contentEditorTranslationsPostMock.mockResolvedValue(jsonResponse({ translation }));

    const allFilesQueue = {
      ...createCatFileResponse().contentEditorFile,
      sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
      provider: null,
      segments: [
        createCatSegment({ externalStringId: "files-other", sourcePath: "res/values/strings.xml" }),
      ],
    };
    const { result } = renderHook(
      () =>
        useContentEditorMutations({
          ...contentEditorApiTestContext,
          sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
          contentEditorFile: allFilesQueue,
          failures: new ContentEditorFailures(),
          queueSync: queueSyncFake.sync,
        }),
      { wrapper: ContentEditorTestProviders },
    );

    // Polish `few`, which a German queue leaves out, saved from All languages.
    await expect(
      result.current.saveTranslation({ externalStringId: "files-few", text: "%d pliki" }),
    ).rejects.toThrow();
    await act(async () => {
      await result.current.saveTranslation({
        externalStringId: "files-few",
        targetLocale: "pl-PL",
        text: "%d pliki",
        fileIdentity: { sourcePath: "res/values/strings.xml" },
      });
    });

    expect(contentEditorTranslationsPostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          sourcePath: "res/values/strings.xml",
          externalStringId: "files-few",
          targetLocale: "pl-PL",
        }),
      }),
    );
  });

  it("throws when saving with a provider record missing an external resource id", async () => {
    const { result } = renderCatMutations({
      ...createCatFileResponse().contentEditorFile,
      provider: {
        ...createCatProviderMeta(),
        externalResourceId: "",
      },
    });

    await expect(
      result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Bonjour",
      }),
    ).rejects.toThrow("Couldn't save the translation. The provider's file identifier is missing.");
    expect(contentEditorTranslationsPostMock).not.toHaveBeenCalled();
  });

  it("posts comments and invalidates detail and comment queries", async () => {
    const comment = createCatComment({ type: "issue", status: "unresolved" });
    contentEditorCommentsPostMock.mockResolvedValue(jsonResponse({ comment }));

    const { result } = renderCatMutations();

    await act(async () => {
      const posted = await result.current.postComment({
        externalStringId: "segment-1",
        text: "Wrong tone.",
        type: "issue",
        issueType: "translation_mistake",
      });
      expect(posted).toEqual(comment);
    });

    expect(contentEditorCommentsPostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          externalStringId: "segment-1",
          externalResourceId: "crowdin-file",
          text: "Wrong tone.",
          type: "issue",
          issueType: "translation_mistake",
        }),
      }),
    );
    // A comment changes no row, but issue and comment filters depend on it.
    expect(queueSyncFake.sync.noteRowsChanged).toHaveBeenCalledWith(["segment-1"]);
    expect(queueSyncFake.sync.refreshRows).not.toHaveBeenCalled();
    expect(invalidateSegmentTargetMock).toHaveBeenCalledWith(
      expect.objectContaining({ externalStringId: "segment-1" }),
    );
    expect(invalidateSegmentCommentsMock).toHaveBeenCalledWith(
      expect.objectContaining({ externalStringId: "segment-1" }),
    );
  });

  it("surfaces API errors when posting comments fails", async () => {
    contentEditorCommentsPostMock.mockResolvedValue(
      errorResponse("comment_post_failed", "Couldn't post the comment.", 403),
    );

    const { result } = renderCatMutations();

    await expect(
      result.current.postComment({
        externalStringId: "segment-1",
        text: "Needs review.",
      }),
    ).rejects.toThrow("Couldn't post the comment.");
  });

  it("resolves comments and invalidates related queries", async () => {
    const comment = createCatComment({ status: "resolved" });
    contentEditorCommentResolvePatchMock.mockResolvedValue(jsonResponse({ comment }));

    const { result } = renderCatMutations();

    await act(async () => {
      const resolved = await result.current.resolveComment({
        externalStringId: "segment-1",
        externalCommentId: "comment-1",
      });
      expect(resolved).toEqual(comment);
    });

    expect(contentEditorCommentResolvePatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        param: expect.objectContaining({ commentId: "comment-1" }),
        json: expect.objectContaining({ externalResourceId: "crowdin-file" }),
      }),
    );
    expect(invalidateSegmentTargetMock).toHaveBeenCalled();
    expect(invalidateSegmentCommentsMock).toHaveBeenCalled();
    expect(queueSyncFake.sync.noteRowsChanged).toHaveBeenCalledWith(["segment-1"]);
  });

  it("counts strings while hiding them takes more than one request", async () => {
    contentEditorStringsHiddenPostMock.mockImplementation(async () =>
      jsonResponse({ updatedCount: 200, isHidden: true }),
    );
    const onProgress = vi.fn();
    const { result } = renderCatMutations();

    await act(async () => {
      await result.current.setStringsHidden({
        externalStringIds: Array.from({ length: 250 }, (_, index) => `segment-${index}`),
        isHidden: true,
        onProgress,
      });
    });

    expect(onProgress.mock.calls).toEqual([
      [0, 250],
      [200, 250],
      [250, 250],
    ]);
  });

  it("hides strings at once, writes them to the queue and refreshes file metadata", async () => {
    contentEditorStringsHiddenPostMock.mockResolvedValue(
      jsonResponse({ updatedCount: 2, isHidden: true }),
    );
    const queryClient = createMutationTestQueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderCatMutations(undefined, undefined, queryClient);

    await act(async () => {
      const saved = await result.current.setStringsHidden({
        externalStringIds: ["segment-1", "segment-2"],
        isHidden: true,
      });
      expect(saved).toEqual({ updatedCount: 2, isHidden: true });
    });

    expect(contentEditorStringsHiddenPostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          sourcePath: contentEditorApiTestContext.sourcePath,
          externalStringIds: ["segment-1", "segment-2"],
          isHidden: true,
        }),
      }),
    );
    expect(queueSyncFake.rowMutations).toHaveLength(1);
    expect(queueSyncFake.rowMutations[0]!.mutation).toEqual({
      kind: "set_hidden",
      segmentIds: ["segment-1", "segment-2"],
      isHidden: true,
    });
    expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledTimes(1);
    expect(queueSyncFake.rowMutations[0]!.reject).not.toHaveBeenCalled();
    expectFileMetadataInvalidated(invalidateQueries);
  });

  it("changes tags at once, drops lists cached for other filters and refreshes the tag list", async () => {
    const setTags = vi.fn().mockResolvedValue({ updatedCount: 1, segments: [] });
    const goSvcClient = { cat: { setTags } } as unknown as GoSvcClient;
    const queryClient = createMutationTestQueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    // A queue loaded earlier for a tag filter, not the one on screen.
    const tagFilterQueueKey = [
      "project-file-content-editor-queue",
      contentEditorApiTestContext.organizationSlug,
      contentEditorApiTestContext.projectId,
      "*",
      "tag-filter",
    ];
    queryClient.setQueryData(tagFilterQueueKey, { segments: [] });

    const { result } = renderCatMutations(undefined, goSvcClient, queryClient);

    await act(async () => {
      await result.current.setTags({
        externalStringIds: ["segment-1"],
        addTags: ["brand-new"],
        removeTags: [],
      });
    });

    expect(setTags).toHaveBeenCalledWith(
      contentEditorApiTestContext.organizationSlug,
      contentEditorApiTestContext.projectId,
      expect.objectContaining({ externalStringIds: ["segment-1"], addTags: ["brand-new"] }),
      {},
    );
    expect(queueSyncFake.rowMutations[0]!.mutation).toEqual({
      kind: "set_tags",
      segmentIds: ["segment-1"],
      addTags: ["brand-new"],
      removeTags: [],
    });
    expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledTimes(1);
    expect(queueSyncFake.sync.dropInactiveLists).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryState(tagFilterQueueKey)).toBeDefined();
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: [
        "content-editor-cat-labels",
        contentEditorApiTestContext.organizationSlug,
        contentEditorApiTestContext.projectId,
      ],
    });
  });

  it("locks strings at once and writes them to the queue on success", async () => {
    contentEditorStringsLockedPostMock.mockResolvedValue(
      jsonResponse({ contentEditorSegmentLock: { updatedCount: 2, isLocked: true } }),
    );

    const { result } = renderCatMutations();

    await act(async () => {
      const saved = await result.current.setStringsLocked({
        externalStringIds: ["segment-1", "segment-2"],
        isLocked: true,
      });
      expect(saved).toEqual({ updatedCount: 2, isLocked: true });
    });

    expect(contentEditorStringsLockedPostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          sourcePath: contentEditorApiTestContext.sourcePath,
          targetLocale: contentEditorApiTestContext.targetLocale,
          externalStringIds: ["segment-1", "segment-2"],
          isLocked: true,
        }),
      }),
    );
    expect(queueSyncFake.rowMutations[0]!.mutation).toEqual({
      kind: "set_locked",
      segmentIds: ["segment-1", "segment-2"],
      isLocked: true,
    });
    expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledTimes(1);
  });

  it("surfaces API errors when hiding strings fails", async () => {
    contentEditorStringsHiddenPostMock.mockResolvedValue(
      errorResponse(
        "crowdin_hidden_strings_forbidden",
        "Crowdin did not allow updating hidden strings.",
        400,
      ),
    );
    const queryClient = createMutationTestQueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderCatMutations(undefined, undefined, queryClient);

    await expect(
      result.current.setStringsHidden({
        externalStringIds: ["segment-1"],
        isHidden: true,
      }),
    ).rejects.toThrow("Crowdin did not allow updating hidden strings.");
    // The row goes back to how it was, and is read again in case an earlier chunk was saved.
    expect(queueSyncFake.rowMutations[0]!.reject).toHaveBeenCalledTimes(1);
    expect(queueSyncFake.rowMutations[0]!.confirm).not.toHaveBeenCalled();
    expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-1"]);
    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it("omits externalResourceId for native projects without a provider", async () => {
    const translation = createCatTranslation();
    contentEditorTranslationsPostMock.mockResolvedValue(jsonResponse({ translation }));

    const nativeFile = {
      ...createCatFileResponse().contentEditorFile,
      provider: null,
    };

    const { result } = renderHook(
      () =>
        useContentEditorMutations({
          ...contentEditorApiTestContext,
          contentEditorFile: nativeFile,
          failures: new ContentEditorFailures(),
          queueSync: queueSyncFake.sync,
        }),
      { wrapper: ContentEditorTestProviders },
    );

    await act(async () => {
      await result.current.saveTranslation({
        externalStringId: "native-key-1",
        text: "Bonjour",
      });
    });

    expect(contentEditorTranslationsPostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          externalStringId: "native-key-1",
          text: "Bonjour",
        }),
      }),
    );
    const lastCall = contentEditorTranslationsPostMock.mock.calls.at(-1)?.[0] as {
      json: { externalResourceId?: string };
    };
    expect(lastCall.json.externalResourceId).toBeUndefined();
  });

  it("tracks pending state while mutations are in flight", async () => {
    let resolveSave: (value: Response) => void = () => undefined;
    contentEditorTranslationsPostMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveSave = resolve;
        }),
    );

    const { result } = renderCatMutations();

    let savePromise: Promise<unknown>;
    act(() => {
      savePromise = result.current.saveTranslation({
        externalStringId: "segment-1",
        text: "Bonjour",
      });
    });

    await waitFor(() => expect(result.current.isSaving).toBe(true));

    await act(async () => {
      resolveSave(jsonResponse({ translation: createCatTranslation() }));
      await savePromise;
    });

    await waitFor(() => expect(result.current.isSaving).toBe(false));
  });

  it("hides native source strings at once and refreshes file metadata", async () => {
    contentEditorStringsHiddenPostMock.mockResolvedValue(
      jsonResponse({ updatedCount: 2, isHidden: true }),
    );
    const queryClient = createMutationTestQueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    const nativeFile = {
      ...createCatFileResponse().contentEditorFile,
      provider: null,
    };
    const { result } = renderCatMutations(nativeFile, undefined, queryClient);

    await act(async () => {
      const response = await result.current.setStringsHidden({
        externalStringIds: ["segment-1", "segment-2"],
        isHidden: true,
      });
      expect(response).toEqual({ updatedCount: 2, isHidden: true });
    });

    expect(contentEditorStringsHiddenPostMock).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          sourcePath: contentEditorApiTestContext.sourcePath,
          externalStringIds: ["segment-1", "segment-2"],
          isHidden: true,
        }),
      }),
    );
    expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledTimes(1);
    expectFileMetadataInvalidated(invalidateQueries);
  });

  it("chunks hidden-string updates to the native batch limit", async () => {
    contentEditorStringsHiddenPostMock.mockImplementation(() =>
      jsonResponse({ updatedCount: 200, isHidden: true }),
    );

    const nativeFile = {
      ...createCatFileResponse().contentEditorFile,
      provider: null,
    };
    const { result } = renderCatMutations(nativeFile);
    const externalStringIds = Array.from({ length: 201 }, (_, index) => `segment-${index + 1}`);

    await act(async () => {
      await result.current.setStringsHidden({
        externalStringIds,
        isHidden: true,
      });
    });

    expect(contentEditorStringsHiddenPostMock).toHaveBeenCalledTimes(2);
    expect(contentEditorStringsHiddenPostMock.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        json: expect.objectContaining({
          externalStringIds: externalStringIds.slice(0, 200),
          isHidden: true,
        }),
      }),
    );
    expect(contentEditorStringsHiddenPostMock.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        json: expect.objectContaining({
          externalStringIds: ["segment-201"],
          isHidden: true,
        }),
      }),
    );
  });
});

describe("useContentEditorMutations optimistic queue rows", () => {
  function nativeFileWith(segments: ReturnType<typeof createCatSegment>[]) {
    return createCatFileResponse({ provider: undefined, segments }).contentEditorFile;
  }

  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((done, fail) => {
      resolve = done;
      reject = fail;
    });
    return { promise, resolve, reject };
  }

  it("shows a hide before the server answers", async () => {
    const answer = deferred<Response>();
    contentEditorStringsHiddenPostMock.mockReturnValue(answer.promise);
    const { result } = renderCatMutations();

    let hide!: Promise<unknown>;
    act(() => {
      hide = result.current.setStringsHidden({ externalStringIds: ["segment-1"], isHidden: true });
    });

    await waitFor(() => expect(queueSyncFake.rowMutations).toHaveLength(1));
    expect(queueSyncFake.rowMutations[0]!.confirm).not.toHaveBeenCalled();

    await act(async () => {
      answer.resolve(jsonResponse({ updatedCount: 1, isHidden: true }));
      await hide;
    });
    expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledTimes(1);
  });

  it("shows each string once when the same id is hidden twice in one request", async () => {
    contentEditorStringsHiddenPostMock.mockResolvedValue(
      jsonResponse({ updatedCount: 1, isHidden: false }),
    );
    const { result } = renderCatMutations();
    await act(async () => {
      await result.current.setStringsHidden({
        externalStringIds: ["segment-1", "segment-1"],
        isHidden: false,
      });
    });
    expect(queueSyncFake.rowMutations[0]!.mutation).toEqual({
      kind: "set_hidden",
      segmentIds: ["segment-1"],
      isHidden: false,
    });
  });

  it("rejects a hide whose second chunk fails, then reads every row of the batch again", async () => {
    contentEditorStringsHiddenPostMock
      .mockImplementationOnce(() => jsonResponse({ updatedCount: 200, isHidden: true }))
      .mockImplementationOnce(() => errorResponse("hidden_failed", "Hiding failed.", 500));
    const { result } = renderCatMutations({
      ...createCatFileResponse().contentEditorFile,
      provider: null,
    });
    const externalStringIds = Array.from({ length: 201 }, (_, index) => `segment-${index + 1}`);

    await expect(
      result.current.setStringsHidden({ externalStringIds, isHidden: true }),
    ).rejects.toThrow("Hiding failed.");
    await waitFor(() => expect(queueSyncFake.rowMutations[0]!.reject).toHaveBeenCalledTimes(1));
    expect(queueSyncFake.rowMutations[0]!.confirm).not.toHaveBeenCalled();
    expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(externalStringIds);
  });

  it("rejects a lock the server refuses and reads the rows again", async () => {
    contentEditorStringsLockedPostMock.mockResolvedValue(
      errorResponse("lock_failed", "Locking failed.", 403),
    );
    const { result } = renderCatMutations();
    await expect(
      result.current.setStringsLocked({ externalStringIds: ["segment-2"], isLocked: true }),
    ).rejects.toThrow("Locking failed.");
    await waitFor(() => expect(queueSyncFake.rowMutations[0]!.reject).toHaveBeenCalledTimes(1));
    expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-2"]);
  });

  it("sets and clears the max length at once", async () => {
    const setMaxLength = vi.fn().mockResolvedValue({});
    const goSvcClient = { cat: { setMaxLength } } as unknown as GoSvcClient;
    const { result } = renderCatMutations(nativeFileWith([createCatSegment()]), goSvcClient);

    await act(async () => {
      await result.current.setMaxLength({ externalStringId: "segment-1", maxLength: 40 });
      await result.current.setMaxLength({ externalStringId: "segment-1", maxLength: null });
    });

    expect(queueSyncFake.rowMutations.map((entry) => entry.mutation)).toEqual([
      { kind: "set_max_length", segmentIds: ["segment-1"], maxLength: 40 },
      { kind: "set_max_length", segmentIds: ["segment-1"], maxLength: null },
    ]);
    for (const entry of queueSyncFake.rowMutations) {
      expect(entry.confirm).toHaveBeenCalledTimes(1);
    }
    expect(queueSyncFake.sync.refreshRows).not.toHaveBeenCalled();
  });

  it("drops a max length the server refuses", async () => {
    const setMaxLength = vi.fn().mockRejectedValue(new Error("nope"));
    const goSvcClient = { cat: { setMaxLength } } as unknown as GoSvcClient;
    const { result } = renderCatMutations(nativeFileWith([createCatSegment()]), goSvcClient);
    await expect(
      result.current.setMaxLength({ externalStringId: "segment-1", maxLength: 40 }),
    ).rejects.toThrow();
    await waitFor(() => expect(queueSyncFake.rowMutations[0]!.reject).toHaveBeenCalledTimes(1));
    expect(queueSyncFake.rowMutations[0]!.confirm).not.toHaveBeenCalled();
  });

  it("sets a design link at once and drops it when refused", async () => {
    const setDesignUrl = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("bad link"));
    const goSvcClient = { cat: { setDesignUrl } } as unknown as GoSvcClient;
    const { result } = renderCatMutations(nativeFileWith([createCatSegment()]), goSvcClient);

    await act(async () => {
      await result.current.setDesignUrl({
        externalStringId: "segment-1",
        designUrl: "https://figma.com/file/1",
      });
    });
    await expect(
      result.current.setDesignUrl({ externalStringId: "segment-1", designUrl: null }),
    ).rejects.toThrow();

    expect(queueSyncFake.rowMutations.map((entry) => entry.mutation)).toEqual([
      { kind: "set_design_url", segmentIds: ["segment-1"], designUrl: "https://figma.com/file/1" },
      { kind: "set_design_url", segmentIds: ["segment-1"], designUrl: null },
    ]);
    expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(queueSyncFake.rowMutations[1]!.reject).toHaveBeenCalledTimes(1));
  });

  it("sets one character limit on several strings, and on every copy of a merged row", async () => {
    const setMaxLengths = vi.fn().mockResolvedValue({ updatedCount: 1, maxLength: 24 });
    const goSvcClient = { cat: { setMaxLengths } } as unknown as GoSvcClient;
    const groupScope = { sourcePath: contentEditorApiTestContext.sourcePath };
    const { result } = renderCatMutations(
      nativeFileWith([
        createCatSegment(),
        createCatSegment({ externalStringId: "segment-2" }),
        createCatSegment({ externalStringId: "segment-3", occurrenceCount: 3 }),
      ]),
      goSvcClient,
      undefined,
      undefined,
      groupScope,
    );

    await act(async () => {
      await result.current.setMaxLengths({
        externalStringIds: ["segment-1", "segment-3", "segment-2"],
        maxLength: 24,
      });
    });

    expect(setMaxLengths.mock.calls.map((call) => call[2])).toEqual([
      {
        sourcePath: contentEditorApiTestContext.sourcePath,
        externalStringIds: ["segment-1", "segment-2"],
        maxLength: 24,
      },
      {
        sourcePath: contentEditorApiTestContext.sourcePath,
        externalStringIds: ["segment-3"],
        maxLength: 24,
        group: groupScope,
      },
    ]);
    expect(queueSyncFake.rowMutations.map((entry) => entry.mutation)).toEqual([
      {
        kind: "set_max_length",
        segmentIds: ["segment-1", "segment-3", "segment-2"],
        maxLength: 24,
      },
    ]);
    expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledTimes(1);
    // The limit of the other copies comes from the server.
    expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-3"]);
  });

  it("puts the old limits back when the server refuses one for several strings", async () => {
    const setMaxLengths = vi.fn().mockRejectedValue(new Error("limits failed"));
    const goSvcClient = { cat: { setMaxLengths } } as unknown as GoSvcClient;
    const { result } = renderCatMutations(undefined, goSvcClient);
    await expect(
      result.current.setMaxLengths({ externalStringIds: ["segment-1"], maxLength: null }),
    ).rejects.toThrow();
    await waitFor(() => expect(queueSyncFake.rowMutations[0]!.reject).toHaveBeenCalledTimes(1));
    expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-1"]);
  });

  it("deletes comments in batches, and reads them again after a batch fails", async () => {
    const deleteComments = vi
      .fn()
      .mockResolvedValueOnce({ deletedCount: 5 })
      .mockResolvedValueOnce({ deletedCount: 2 })
      .mockResolvedValueOnce({ deletedCount: 1 })
      .mockRejectedValueOnce(new Error("The connection was lost."));
    const goSvcClient = { cat: { deleteComments } } as unknown as GoSvcClient;
    const queryClient = new QueryClient();
    const { result } = renderCatMutations(undefined, goSvcClient, queryClient);
    const externalStringIds = Array.from({ length: 201 }, (_, index) => `segment-${index + 1}`);
    const keyOf = (externalStringId: string, targetLocale: string) =>
      projectFileCatSegmentCommentsQueryKey({
        ...contentEditorApiTestContext,
        externalStringId,
        targetLocale,
      });
    const { targetLocale } = contentEditorApiTestContext;
    const isStale = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated;
    const ticked = keyOf("segment-201", targetLocale);
    const others = [keyOf("segment-900", targetLocale), keyOf("segment-201", "ja-JP")];
    for (const key of [ticked, ...others]) queryClient.setQueryData(key, []);
    const onProgress = vi.fn();

    await act(async () => {
      expect(
        await result.current.deleteComments({ externalStringIds, onlyResolved: true, onProgress }),
      ).toEqual({ deletedCount: 7 });
    });
    expect(deleteComments.mock.calls.map((call) => call[2])).toEqual(
      [externalStringIds.slice(0, 200), ["segment-201"]].map((ids) => ({
        sourcePath: contentEditorApiTestContext.sourcePath,
        targetLocale,
        externalStringIds: ids,
        onlyResolved: true,
      })),
    );
    expect(onProgress).toHaveBeenLastCalledWith(201, 201);
    expect(isStale(ticked)).toBe(true);
    expect(others.map(isStale)).toEqual([false, false]);
    expect(queueSyncFake.sync.noteRowsChanged).toHaveBeenCalledWith(externalStringIds);

    queryClient.setQueryData(ticked, []);
    await act(async () => {
      await expect(
        result.current.deleteComments({ externalStringIds, onlyResolved: false }),
      ).rejects.toThrow();
    });
    expect(isStale(ticked)).toBe(true);
  });

  it("drops tags the server refuses without touching other cached lists", async () => {
    const setTags = vi.fn().mockRejectedValue(new Error("tags failed"));
    const goSvcClient = { cat: { setTags } } as unknown as GoSvcClient;
    const { result } = renderCatMutations(undefined, goSvcClient);
    await expect(
      result.current.setTags({ externalStringIds: ["segment-1"], addTags: ["x"], removeTags: [] }),
    ).rejects.toThrow();
    await waitFor(() => expect(queueSyncFake.rowMutations[0]!.reject).toHaveBeenCalledTimes(1));
    expect(queueSyncFake.sync.dropInactiveLists).not.toHaveBeenCalled();
    expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-1"]);
  });

  it("shows a new source text at once, then reads its row and targets again", async () => {
    const setSourceText = vi.fn().mockResolvedValue({});
    const goSvcClient = { cat: { setSourceText } } as unknown as GoSvcClient;
    const queryClient = createMutationTestQueryClient();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderCatMutations(
      nativeFileWith([createCatSegment()]),
      goSvcClient,
      queryClient,
    );

    await act(async () => {
      await result.current.setSourceText({
        externalStringId: "segment-1",
        sourceText: "Checkout now",
        keepApproved: false,
      });
    });

    expect(queueSyncFake.rowMutations[0]!.mutation).toEqual({
      kind: "set_source_text",
      segmentIds: ["segment-1"],
      sourceText: "Checkout now",
    });
    expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledTimes(1);
    // The server decides how often the new text repeats and which group it joins.
    expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-1"]);
    expect(invalidateQueries).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: [
          "project-file-content-editor-segment-target",
          contentEditorApiTestContext.organizationSlug,
          contentEditorApiTestContext.projectId,
        ],
      }),
    );
  });

  describe("source review", () => {
    const groupScope = { sourcePath: contentEditorApiTestContext.sourcePath };

    function renderReview(
      answer: (body: { externalStringIds: string[]; group?: unknown }) => object,
    ) {
      const setSourceApproved = vi.fn(async (_org, _project, body) => answer(body));
      const goSvcClient = { cat: { setSourceApproved } } as unknown as GoSvcClient;
      const { result } = renderCatMutations(
        nativeFileWith([
          createCatSegment({ sourceText: "Checkout", sourceReviewPending: true }),
          createCatSegment({
            externalStringId: "segment-2",
            sourceText: "Pay",
            sourceReviewPending: true,
          }),
          createCatSegment({
            externalStringId: "segment-3",
            sourceText: "Save",
            occurrenceCount: 3,
            sourceReviewPending: true,
          }),
        ]),
        goSvcClient,
        undefined,
        undefined,
        groupScope,
      );
      return { result, bodies: () => setSourceApproved.mock.calls.map((call) => call[2]) };
    }

    it("approves the text on screen in one request, and a merged row's copies in its own", async () => {
      const { result, bodies } = renderReview((body) => ({
        updatedIds: body.group ? ["segment-3", "copy-1"] : body.externalStringIds,
        changedIds: [],
        approvedAt: body.group ? "second" : "first",
      }));

      let saved: unknown;
      await act(async () => {
        saved = await result.current.approveSourceText({
          externalStringIds: ["segment-1", "segment-2", "segment-3"],
        });
      });

      expect(saved).toEqual({
        approvals: [
          { externalStringIds: ["segment-1", "segment-2"], approvedAt: "first" },
          { externalStringIds: ["segment-3", "copy-1"], approvedAt: "second" },
        ],
        changedIds: [],
      });
      expect(bodies()).toEqual([
        {
          sourcePath: groupScope.sourcePath,
          externalStringIds: ["segment-1", "segment-2"],
          sourceTexts: ["Checkout", "Pay"],
          isApproved: true,
        },
        {
          sourcePath: groupScope.sourcePath,
          externalStringIds: ["segment-3"],
          sourceTexts: ["Save"],
          isApproved: true,
          group: groupScope,
        },
      ]);
      expect(queueSyncFake.rowMutations[0]!.mutation).toEqual({
        kind: "set_source_review",
        segmentIds: ["segment-1", "segment-2", "segment-3"],
        isPending: false,
      });
      expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledTimes(1);
    });

    it("reads the rows again when a text changed before the approval arrived", async () => {
      const { result } = renderReview(() => ({
        updatedIds: ["segment-1"],
        changedIds: ["segment-2"],
        approvedAt: "first",
      }));
      await act(async () => {
        await result.current.approveSourceText({ externalStringIds: ["segment-1", "segment-2"] });
      });
      expect(queueSyncFake.rowMutations[0]!.confirm).not.toHaveBeenCalled();
      expect(queueSyncFake.rowMutations[0]!.reject).toHaveBeenCalledTimes(1);
      expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-1", "segment-2"]);
    });

    it("takes back only the approvals it is given, copies included", async () => {
      const { result, bodies } = renderReview(() => ({
        updatedIds: ["segment-3", "copy-1"],
        changedIds: [],
        approvedAt: null,
      }));
      await act(async () => {
        await result.current.undoSourceApproval({
          rowIds: ["segment-3"],
          approvals: [{ externalStringIds: ["segment-3", "copy-1"], approvedAt: "second" }],
        });
      });
      expect(bodies()).toEqual([
        {
          sourcePath: groupScope.sourcePath,
          externalStringIds: ["segment-3", "copy-1"],
          isApproved: false,
          approvedAt: "second",
        },
      ]);
      expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-3"]);
    });
  });

  it("drops a source text the server refuses and reads nothing", async () => {
    const setSourceText = vi.fn().mockRejectedValue(new Error("refused"));
    const goSvcClient = { cat: { setSourceText } } as unknown as GoSvcClient;
    const { result } = renderCatMutations(nativeFileWith([createCatSegment()]), goSvcClient);
    await expect(
      result.current.setSourceText({
        externalStringId: "segment-1",
        sourceText: "x",
        keepApproved: true,
      }),
    ).rejects.toThrow();
    await waitFor(() => expect(queueSyncFake.rowMutations[0]!.reject).toHaveBeenCalledTimes(1));
    expect(queueSyncFake.sync.refreshRows).not.toHaveBeenCalled();
  });

  it("reads only the image's row again after an image change", async () => {
    contentEditorImagesRegeneratePostMock.mockImplementation(() =>
      jsonResponse({ imageVariant: { id: "variant_1" } }),
    );
    const { result } = renderCatMutations(nativeFileWith([createCatSegment()]));
    await act(async () => {
      await result.current.regenerateImage({ externalStringId: "segment-1" });
    });
    expect(queueSyncFake.sync.refreshRows).toHaveBeenCalledWith(["segment-1"]);
    expect(queueSyncFake.sync.refreshAfterUnknownChanges).not.toHaveBeenCalled();
  });

  describe("grouped rows", () => {
    const groupScope = { sourcePath: contentEditorApiTestContext.sourcePath };

    function renderGrouped(segment: Parameters<typeof createCatSegment>[0], saveTranslation: Mock) {
      const goSvcClient = { cat: { saveTranslation } } as unknown as GoSvcClient;
      return renderCatMutations(
        nativeFileWith([createCatSegment(segment)]),
        goSvcClient,
        undefined,
        undefined,
        groupScope,
      );
    }

    it("settles a grouped row at once when a save writes all of its occurrences", async () => {
      const answer = deferred<{ translation: ReturnType<typeof createCatTranslation> }>();
      const saveTranslation = vi.fn().mockReturnValue(answer.promise);
      const { result } = renderGrouped(
        {
          occurrenceCount: 3,
          groupStatus: "pending",
          divergentLocales: ["fr", "de"],
        },
        saveTranslation,
      );

      let save!: Promise<unknown>;
      act(() => {
        save = result.current.saveTranslation({
          externalStringId: "segment-1",
          text: "Bonjour",
          approve: true,
        });
      });

      // Shown before the server answers: the copies agree and are approved.
      await waitFor(() => expect(queueSyncFake.rowMutations).toHaveLength(1));
      expect(queueSyncFake.rowMutations[0]!.mutation).toEqual({
        kind: "settle_group",
        segmentIds: ["segment-1"],
        locale: "fr",
        groupStatus: "reviewed",
      });
      expect(saveTranslation.mock.calls[0]![2]).toEqual(
        expect.objectContaining({ group: groupScope }),
      );

      // The server did not approve: the row settles as translated, not reviewed.
      await act(async () => {
        answer.resolve({ translation: createCatTranslation({ isApproved: false }) });
        await save;
      });
      expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledWith({
        kind: "settle_group",
        segmentIds: ["segment-1"],
        locale: "fr",
        groupStatus: "needs_review",
      });
      // A save to every occurrence leaves nothing for the server to work out.
      expect(queueSyncFake.sync.refreshRows).not.toHaveBeenCalled();
      expect(queueSyncFake.sync.noteRowsChanged).toHaveBeenCalledWith(["segment-1"]);
    });

    it("settles an empty group save as pending", async () => {
      const saveTranslation = vi
        .fn()
        .mockResolvedValue({ translation: createCatTranslation({ text: "", isApproved: false }) });
      const { result } = renderGrouped(
        { occurrenceCount: 2, groupStatus: "needs_review" },
        saveTranslation,
      );
      await act(async () => {
        await result.current.saveTranslation({ externalStringId: "segment-1", text: "  " });
      });
      expect(queueSyncFake.rowMutations[0]!.mutation).toEqual(
        expect.objectContaining({ groupStatus: "pending" }),
      );
      expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledWith(
        expect.objectContaining({ groupStatus: "pending" }),
      );
    });

    it("settles only the divergence of another language's group save", async () => {
      const saveTranslation = vi
        .fn()
        .mockResolvedValue({ translation: createCatTranslation({ isApproved: true }) });
      const { result } = renderGrouped(
        { occurrenceCount: 2, groupStatus: "pending", divergentLocales: ["de"] },
        saveTranslation,
      );
      await act(async () => {
        await result.current.saveTranslation({
          externalStringId: "segment-1",
          text: "Hallo",
          approve: true,
          targetLocale: "de",
        });
      });
      // The summary's status describes the queue's language (fr) only.
      expect(queueSyncFake.rowMutations[0]!.mutation).toEqual({
        kind: "settle_group",
        segmentIds: ["segment-1"],
        locale: "de",
      });
      expect(queueSyncFake.rowMutations[0]!.confirm).toHaveBeenCalledWith({
        kind: "settle_group",
        segmentIds: ["segment-1"],
        locale: "de",
      });
    });

    it("drops the settled summary when the group save fails", async () => {
      const saveTranslation = vi.fn().mockRejectedValue(new Error("group save failed"));
      const { result } = renderGrouped(
        { occurrenceCount: 2, groupStatus: "pending" },
        saveTranslation,
      );
      await expect(
        result.current.saveTranslation({ externalStringId: "segment-1", text: "Bonjour" }),
      ).rejects.toThrow();
      await waitFor(() => expect(queueSyncFake.rowMutations[0]!.reject).toHaveBeenCalledTimes(1));
      expect(queueSyncFake.rowMutations[0]!.confirm).not.toHaveBeenCalled();
      expect(queueSyncFake.sync.noteRowsChanged).not.toHaveBeenCalled();
    });

    it("does not settle a grouped row with a single occurrence", async () => {
      const saveTranslation = vi.fn().mockResolvedValue({ translation: createCatTranslation() });
      const { result } = renderGrouped({ occurrenceCount: 1 }, saveTranslation);
      await act(async () => {
        await result.current.saveTranslation({ externalStringId: "segment-1", text: "Bonjour" });
      });
      expect(queueSyncFake.sync.beginRowMutation).not.toHaveBeenCalled();
      expect(saveTranslation.mock.calls[0]![2]).not.toHaveProperty("group");
      expect(queueSyncFake.sync.noteRowsChanged).toHaveBeenCalledWith(["segment-1"]);
    });

    it("does not settle a row of an individual list, even with a group scope", async () => {
      const saveTranslation = vi.fn().mockResolvedValue({ translation: createCatTranslation() });
      const { result } = renderGrouped({ repetitionCount: 4 }, saveTranslation);
      await act(async () => {
        await result.current.saveTranslation({ externalStringId: "segment-1", text: "Bonjour" });
      });
      expect(queueSyncFake.sync.beginRowMutation).not.toHaveBeenCalled();
    });
  });

  describe("with live edits", () => {
    const shown = createCatTranslation({ text: "Bonjour", version: 3 });
    const live = {
      editRoute: vi.fn(() => "live"),
      save: vi.fn(),
      addComment: vi.fn(() => Promise.resolve(true)),
      resolveComment: vi.fn(() => Promise.resolve(true)),
      onSettled: vi.fn(() => () => {}),
    };
    const rest = { saveTranslation: vi.fn(), saveComment: vi.fn() };
    const nativeFile = { ...createCatFileResponse().contentEditorFile, provider: null };

    function renderLive(route: string) {
      live.editRoute.mockReturnValue(route);
      live.save.mockResolvedValue({ ...shown, text: "Salut" });
      const queryClient = createMutationTestQueryClient();
      const target = {
        organizationSlug: contentEditorApiTestContext.organizationSlug,
        projectId: contentEditorApiTestContext.projectId,
        sourcePath: contentEditorApiTestContext.sourcePath,
        externalResourceId: undefined,
        resourceType: undefined,
        targetLocale: contentEditorApiTestContext.targetLocale,
        externalStringId: "segment-1",
      };
      queryClient.setQueryData(projectFileCatSegmentTargetQueryKey(target), shown);
      return renderCatMutations(
        {
          ...nativeFile,
          segments: nativeFile.segments.map((segment) => ({
            ...segment,
            externalResourceId: undefined,
            resourceType: undefined,
          })),
        } as typeof nativeFile,
        { cat: rest } as unknown as GoSvcClient,
        queryClient,
        null,
        null,
        live as unknown as ContentEditorLiveSync,
      );
    }
    const variables = { externalStringId: "segment-1", text: "Salut", approve: false };

    it("saves and comments through them, against the version on screen", async () => {
      const { result } = renderLive("live");
      await act(async () => {
        await expect(result.current.saveTranslation(variables)).resolves.toMatchObject({
          text: "Salut",
        });
        await result.current.postComment({ externalStringId: "segment-1", text: "Why?" });
      });
      expect(live.save).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ baseVersion: 3, baseText: "Bonjour", approve: false }),
        { waitForAnswer: false },
      );
      expect(live.addComment).toHaveBeenCalledTimes(1);
      expect(rest.saveTranslation).not.toHaveBeenCalled();
      expect(rest.saveComment).not.toHaveBeenCalled();
    });

    it("stores a comment's picture with the file and language of the comment", async () => {
      const uploadCommentImage = vi.fn().mockResolvedValue({ id: "file_1", url: "/files/file_1" });
      Object.assign(rest, { uploadCommentImage });
      const { result } = renderLive("live");
      const image = new File(["png"], "checkout.png", { type: "image/png" });
      const upload = (targetLocale?: string) =>
        result.current.uploadCommentImage(image, { externalStringId: "segment-1", targetLocale });
      await expect(upload()).resolves.toMatchObject({ url: "/files/file_1" });
      await upload("de-DE");
      expect(uploadCommentImage.mock.calls.map((call) => call[3])).toEqual([
        {
          sourcePath: contentEditorApiTestContext.sourcePath,
          targetLocale: contentEditorApiTestContext.targetLocale,
        },
        { sourcePath: contentEditorApiTestContext.sourcePath, targetLocale: "de-DE" },
      ]);
      uploadCommentImage.mockRejectedValueOnce(
        new GoSvcClientError({ code: "file_upload_too_large", message: "Too large", status: 413 }),
      );
      await expect(upload()).rejects.toThrow("image_too_large");
    });

    it("follows a thread in the file and language of its comment", async () => {
      const followedThreads = vi.fn().mockResolvedValue(["thread-1"]);
      const setThreadFollowed = vi.fn().mockResolvedValue(undefined);
      Object.assign(rest, { followedThreads, setThreadFollowed });
      const { result } = renderLive("live");
      const { sourcePath, targetLocale } = contentEditorApiTestContext;
      await expect(result.current.listFollowedThreads("segment-1")).resolves.toEqual(["thread-1"]);
      expect(followedThreads.mock.lastCall!.slice(2, 4)).toEqual([
        "segment-1",
        { sourcePath, targetLocale },
      ]);
      await result.current.setThreadFollowed({
        externalStringId: "segment-1",
        externalCommentId: "thread-1",
        following: true,
        targetLocale: "de-DE",
      });
      expect(setThreadFollowed.mock.lastCall!.slice(2, 5)).toEqual([
        "thread-1",
        true,
        { sourcePath, targetLocale: "de-DE" },
      ]);
    });

    it("changes and deletes a comment in the file and language it is in", async () => {
      const { sourcePath } = contentEditorApiTestContext;
      const place = { sourcePath, targetLocale: "de-DE" };
      const target = {
        externalStringId: "segment-1",
        externalCommentId: "thread-1",
        targetLocale: "de-DE",
      };
      const editComment = vi.fn().mockResolvedValue({ externalCommentId: "thread-1", text: "New" });
      const deleteComment = vi.fn().mockResolvedValue(undefined);
      Object.assign(rest, { editComment, deleteComment });
      const { result } = renderLive("live");
      await result.current.editComment({ ...target, text: "New", mentionedUserIds: ["user-1"] });
      expect(editComment.mock.lastCall!.slice(2, 5)).toEqual([
        "thread-1",
        { text: "New", mentionedUserIds: ["user-1"] },
        place,
      ]);

      const onDeleted = vi.fn();
      deleteComment.mockRejectedValueOnce(new Error("forbidden"));
      await expect(result.current.deleteComment({ ...target, onDeleted })).rejects.toThrow();
      expect(onDeleted).not.toHaveBeenCalled();
      await result.current.deleteComment({ ...target, onDeleted });
      expect(deleteComment.mock.lastCall!.slice(2, 4)).toEqual(["thread-1", place]);
      expect(onDeleted).toHaveBeenCalledOnce();
    });

    it("refuses a document's paragraph that the server refused or did not answer", async () => {
      const { result } = renderLive("live");
      const saveParagraph = () =>
        result.current.saveTranslation({ ...variables, baseVersion: 2, requireAnswer: true });
      live.save.mockRejectedValueOnce(
        new ContentEditorRejectedSaveError({
          reason: RejectReason.CONFLICT,
          message: "stale_base",
        } as ContentEditorRejectedSaveError["rejection"]),
      );
      await act(async () => {
        await expect(saveParagraph()).rejects.toBeInstanceOf(ContentEditorStaleTranslationError);
      });
      expect(live.save).toHaveBeenLastCalledWith(
        expect.objectContaining({ baseVersion: 2 }),
        expect.objectContaining({ requireAnswer: true }),
      );
      live.save.mockRejectedValueOnce(new ContentEditorUnansweredSaveError());
      await act(async () => {
        await expect(saveParagraph()).rejects.toThrow();
      });
    });

    it("keeps a save that REST could not deliver", async () => {
      rest.saveTranslation.mockRejectedValue(
        new GoSvcClientError({ code: "network_error", message: "Unable to reach go-svc" }),
      );
      const { result } = renderLive("rest_then_live");
      await act(async () => {
        await expect(result.current.saveTranslation(variables)).resolves.toMatchObject({
          text: "Salut",
        });
      });
      expect(rest.saveTranslation).toHaveBeenCalledTimes(1);
      expect(live.save).toHaveBeenCalledTimes(1);
    });
  });
});
