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

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";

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
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";

const {
  contentEditorTranslationsPostMock,
  contentEditorTranslationsReportingCapturePostMock,
  contentEditorCommentsProductUsageCapturePostMock,
  contentEditorCommentsPostMock,
  contentEditorCommentResolvePatchMock,
  contentEditorStringsHiddenPostMock,
  contentEditorStringsLockedPostMock,
  contentEditorImagesRegeneratePostMock,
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

vi.mock("./use-content-editor-segment-target", () => ({
  useInvalidateCatSegmentTarget: () => invalidateSegmentTargetMock,
  useSyncCatSegmentTargetAfterSave: () => syncSegmentTargetAfterSaveMock,
}));

vi.mock("./use-content-editor-segment-comments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-content-editor-segment-comments")>()),
  useInvalidateCatSegmentComments: () => invalidateSegmentCommentsMock,
}));

import { useContentEditorMutations } from "./use-content-editor-mutations";

const invalidateQueue = vi.fn().mockResolvedValue(undefined);
const onTranslationSaved = vi.fn();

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
) {
  return renderHook(
    () =>
      useContentEditorMutations({
        ...contentEditorApiTestContext,
        contentEditorFile,
        invalidateQueue,
        onTranslationSaved,
        goSvcClient,
        branch,
        groupScope,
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
  it("saves translations and invalidates the queue on success", async () => {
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
    expect(invalidateQueue).toHaveBeenCalled();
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
    expect(invalidateQueue).not.toHaveBeenCalled();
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

  it("coalesces rapid inline saves into one queue refresh", async () => {
    vi.useFakeTimers();
    try {
      contentEditorTranslationsPostMock.mockImplementation(() =>
        Promise.resolve(jsonResponse({ translation: createCatTranslation() })),
      );
      const { result } = renderCatMutations();
      await act(async () => {
        await result.current.saveTranslation({
          externalStringId: "segment-1",
          text: "first",
          coalesceQueueRefresh: true,
        });
        await result.current.saveTranslation({
          externalStringId: "segment-1",
          text: "second",
          coalesceQueueRefresh: true,
        });
      });
      expect(invalidateQueue).not.toHaveBeenCalled();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(750);
      });
      expect(invalidateQueue).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("finishes a saved write even while queue reconciliation is pending", async () => {
    contentEditorTranslationsPostMock.mockResolvedValue(
      jsonResponse({ translation: createCatTranslation() }),
    );
    invalidateQueue.mockImplementationOnce(() => new Promise<void>(() => undefined));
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

  it("waits for the queue refresh after a grouped variant save", async () => {
    const saveTranslation = vi.fn().mockResolvedValue({ translation: createCatTranslation() });
    const goSvcClient = { cat: { saveTranslation } } as unknown as GoSvcClient;
    let finishRefresh!: () => void;
    invalidateQueue.mockImplementationOnce(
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
          },
        })
        .then(() => {
          settled = true;
        });
    });
    await waitFor(() => expect(invalidateQueue).toHaveBeenCalledTimes(1));
    expect(settled).toBe(false);

    await act(async () => {
      finishRefresh();
      await save;
    });
    expect(settled).toBe(true);
  });

  it("does not refresh the queue for each write in a bulk operation", async () => {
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
    expect(invalidateQueue).not.toHaveBeenCalled();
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
    expect(invalidateQueue).not.toHaveBeenCalled();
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
          invalidateQueue,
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
    ).rejects.toThrow("Cannot save translation because the provider file identifier is missing.");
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
    expect(invalidateQueue).toHaveBeenCalled();
    expect(invalidateSegmentTargetMock).toHaveBeenCalledWith(
      expect.objectContaining({ externalStringId: "segment-1" }),
    );
    expect(invalidateSegmentCommentsMock).toHaveBeenCalledWith(
      expect.objectContaining({ externalStringId: "segment-1" }),
    );
  });

  it("surfaces API errors when posting comments fails", async () => {
    contentEditorCommentsPostMock.mockResolvedValue(
      errorResponse("comment_post_failed", "Failed to post comment.", 403),
    );

    const { result } = renderCatMutations();

    await expect(
      result.current.postComment({
        externalStringId: "segment-1",
        text: "Needs review.",
      }),
    ).rejects.toThrow("Failed to post comment.");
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
  });

  it("hides strings and invalidates the queue and file metadata on success", async () => {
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
    expect(invalidateQueue).toHaveBeenCalled();
    expectFileMetadataInvalidated(invalidateQueries);
  });

  it("changes tags through go-svc and refreshes every queue and the project's tag list", async () => {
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
    expect(queryClient.getQueryState(tagFilterQueueKey)?.isInvalidated).toBe(true);
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: [
        "content-editor-cat-labels",
        contentEditorApiTestContext.organizationSlug,
        contentEditorApiTestContext.projectId,
      ],
    });
  });

  it("locks strings and invalidates the queue on success", async () => {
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
    expect(invalidateQueue).toHaveBeenCalled();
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
    expect(invalidateQueue).not.toHaveBeenCalled();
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
          invalidateQueue,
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

  it("hides native source strings and invalidates the queue and file metadata", async () => {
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
    expect(invalidateQueue).toHaveBeenCalled();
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
