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

const {
  enqueueApprovedActivityMock,
  enqueueTranslationUpdatedActivityMock,
  findMustFixMock,
  getMessageFormatMock,
  getSegmentDetailMock,
  isAwaitingSourceReviewMock,
  isLockedMock,
  saveTranslationMock,
  taskRuleAllowsMock,
  updateStatusMock,
  validateSegmentMock,
} = vi.hoisted(() => ({
  enqueueApprovedActivityMock: vi.fn(),
  enqueueTranslationUpdatedActivityMock: vi.fn(),
  findMustFixMock: vi.fn(),
  getMessageFormatMock: vi.fn(),
  getSegmentDetailMock: vi.fn(),
  isAwaitingSourceReviewMock: vi.fn(async () => false),
  isLockedMock: vi.fn(),
  saveTranslationMock: vi.fn(),
  taskRuleAllowsMock: vi.fn(async () => true),
  updateStatusMock: vi.fn(),
  validateSegmentMock: vi.fn(),
}));

vi.mock("@/lib/activity-log/file-segment-events", () => ({
  enqueueStringSegmentApprovedActivity: enqueueApprovedActivityMock,
  enqueueStringSegmentTranslationUpdatedActivity: enqueueTranslationUpdatedActivityMock,
}));

vi.mock("@/lib/projects/content-editor/content-editor-segment-lock-service", () => ({
  isCatSegmentLocked: isLockedMock,
}));

vi.mock("@/lib/projects/content-editor/native-content-editor-service", () => ({
  getNativeProjectContentEditorSegmentDetail: getSegmentDetailMock,
  saveNativeProjectContentEditorTranslation: saveTranslationMock,
  updateNativeProjectTranslationStatus: updateStatusMock,
}));

vi.mock("@/lib/projects/files/source-file-message-format", () => ({
  getRepositorySourceFilePlaceholderSettings: async (...args: unknown[]) => ({
    messageFormat: await getMessageFormatMock(...args),
    placeholderPatterns: [],
  }),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ qaReport: { validateSegment: validateSegmentMock } }),
}));

vi.mock("@/lib/projects/jobs/translator-task-strings", () => ({
  taskRuleAllowsStringWrite: taskRuleAllowsMock,
}));

vi.mock("@/lib/projects/source-review/source-review", () => ({
  isAwaitingSourceReview: isAwaitingSourceReviewMock,
  SOURCE_REVIEW_PENDING_CODE: "source_review_pending",
  SOURCE_REVIEW_PENDING_MESSAGE: "The source text waits for review.",
}));

vi.mock("@/lib/qa/translation-must-fix", () => ({
  findTranslationMustFixViolation: findMustFixMock,
}));

import { setMcpTranslationStatus, updateMcpTranslation } from "./mcp-update-translation";

const INPUT = {
  organizationId: "org_1",
  projectId: "project_1",
  translationKeyId: "key_1",
  targetLocale: "fr-FR",
  canApprove: true,
  actorUserId: "user_1",
  actorRole: "admin" as const,
};

function stubSegment(sourceText: string, targetText?: string) {
  getSegmentDetailMock.mockResolvedValue({
    segment: {
      sourcePath: "locales/en.json",
      sourceText,
    },
    ...(targetText === undefined
      ? {}
      : {
          target: {
            text: targetText,
            status: "draft",
          },
        }),
  });
}

describe("updateMcpTranslation message format", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isLockedMock.mockResolvedValue(false);
    saveTranslationMock.mockResolvedValue({
      text: "Bonjour",
      updatedAt: new Date("2026-10-11T00:00:00.000Z"),
    });
  });

  it("loads the source file format before comparing placeholders", async () => {
    stubSegment("Hello {{name}}");
    getMessageFormatMock.mockResolvedValue("i18next");

    await updateMcpTranslation({
      ...INPUT,
      targetText: "Bonjour {{name}}",
    });

    expect(getMessageFormatMock).toHaveBeenCalledWith({
      organizationId: INPUT.organizationId,
      projectId: INPUT.projectId,
      sourcePath: "locales/en.json",
    });
  });

  it("neither saves nor approves a string whose source text waits for review", async () => {
    stubSegment("Hello", "Bonjour");
    getMessageFormatMock.mockResolvedValue("auto");
    isAwaitingSourceReviewMock.mockResolvedValueOnce(true).mockResolvedValueOnce(true);

    expect(await updateMcpTranslation({ ...INPUT, targetText: "Bonjour" })).toMatchObject({
      ok: false,
      error: "source_review_pending",
    });
    expect(await setMcpTranslationStatus({ ...INPUT, status: "approved" })).toMatchObject({
      ok: false,
      error: "source_review_pending",
    });
    expect(saveTranslationMock).not.toHaveBeenCalled();
    expect(updateStatusMock).not.toHaveBeenCalled();
  });

  it("rejects a dropped i18next interpolation when the file is i18next", async () => {
    stubSegment("Hello {{name}}");
    getMessageFormatMock.mockResolvedValue("i18next");

    const result = await updateMcpTranslation({
      ...INPUT,
      targetText: "Bonjour",
    });

    expect(result).toMatchObject({
      ok: false,
      error: "invalid_translation",
      issues: [expect.objectContaining({ kind: "missing-token", tokens: ["{{name}}"] })],
    });
    expect(saveTranslationMock).not.toHaveBeenCalled();
  });

  it("treats single braces as text when the file is i18next", async () => {
    stubSegment("Hello {name}");
    getMessageFormatMock.mockResolvedValue("i18next");
    saveTranslationMock.mockResolvedValue({
      text: "Bonjour",
      updatedAt: new Date("2026-10-11T00:00:00.000Z"),
    });

    const result = await updateMcpTranslation({
      ...INPUT,
      targetText: "Bonjour",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        id: INPUT.translationKeyId,
        targetText: "Bonjour",
        status: "draft",
        updatedAt: "2026-10-11T00:00:00.000Z",
      },
    });
    expect(saveTranslationMock).toHaveBeenCalledOnce();
  });

  it("records the edit as the agent acting for the signed-in person", async () => {
    stubSegment("Hello");
    getMessageFormatMock.mockResolvedValue("auto");

    await updateMcpTranslation({ ...INPUT, targetText: "Bonjour" });

    expect(saveTranslationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        provenance: "agent",
        actor: { actorCredentialId: null, actorKind: "agent", actorUserId: INPUT.actorUserId },
      }),
    );
    expect(enqueueTranslationUpdatedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorKind: "agent",
        actorUserId: INPUT.actorUserId,
        segmentId: INPUT.translationKeyId,
        sourcePath: "locales/en.json",
        targetLocale: INPUT.targetLocale,
        nextStatus: "draft",
      }),
    );
  });

  it("still rejects a dropped ICU argument when the file is auto", async () => {
    stubSegment("Hello {name}");
    getMessageFormatMock.mockResolvedValue("auto");

    const result = await updateMcpTranslation({
      ...INPUT,
      targetText: "Bonjour",
    });

    expect(result).toMatchObject({
      ok: false,
      error: "invalid_translation",
      issues: [expect.objectContaining({ kind: "missing-token", tokens: ["{name}"] })],
    });
    expect(saveTranslationMock).not.toHaveBeenCalled();
  });

  it("does not treat extra target interpolations as a hard failure", async () => {
    stubSegment("Hello {{name}}");
    getMessageFormatMock.mockResolvedValue("i18next");
    saveTranslationMock.mockResolvedValue({
      text: "Bonjour {{name}} {{unused}}",
      updatedAt: new Date("2026-10-11T00:00:00.000Z"),
    });

    const result = await updateMcpTranslation({
      ...INPUT,
      targetText: "Bonjour {{name}} {{unused}}",
    });

    expect(result).toMatchObject({
      ok: true,
      value: { targetText: "Bonjour {{name}} {{unused}}", status: "draft" },
    });
    expect(saveTranslationMock).toHaveBeenCalledOnce();
  });

  it("rejects an empty target when approve is requested", async () => {
    stubSegment("Hello");
    getMessageFormatMock.mockResolvedValue("auto");

    const result = await updateMcpTranslation({
      ...INPUT,
      targetText: "   ",
      approve: true,
    });

    expect(result).toEqual({
      ok: false,
      error: "invalid_translation",
      issues: [{ kind: "empty-target" }],
      message: "The translation is empty",
    });
    expect(getMessageFormatMock).not.toHaveBeenCalled();
    expect(saveTranslationMock).not.toHaveBeenCalled();
    expect(enqueueApprovedActivityMock).not.toHaveBeenCalled();
  });

  it("allows an empty draft when approve is not requested", async () => {
    stubSegment("Hello");
    getMessageFormatMock.mockResolvedValue("auto");
    saveTranslationMock.mockResolvedValue({
      text: "",
      updatedAt: new Date("2026-10-11T00:00:00.000Z"),
    });

    const result = await updateMcpTranslation({
      ...INPUT,
      targetText: "",
    });

    expect(result).toMatchObject({
      ok: true,
      value: { targetText: "", status: "draft" },
    });
    expect(saveTranslationMock).toHaveBeenCalledOnce();
    expect(enqueueApprovedActivityMock).not.toHaveBeenCalled();
  });

  it("enqueues approval activity when a valid target is saved and approved", async () => {
    stubSegment("Hello {{name}}");
    getMessageFormatMock.mockResolvedValue("i18next");
    saveTranslationMock.mockResolvedValue({
      text: "Bonjour {{name}}",
      updatedAt: new Date("2026-10-11T00:00:00.000Z"),
    });

    const result = await updateMcpTranslation({
      ...INPUT,
      targetText: "Bonjour {{name}}",
      approve: true,
    });

    expect(result).toMatchObject({
      ok: true,
      value: { targetText: "Bonjour {{name}}", status: "approved" },
    });
    expect(enqueueApprovedActivityMock).toHaveBeenCalledOnce();
    expect(enqueueApprovedActivityMock).toHaveBeenCalledWith({
      actorCredentialId: null,
      actorKind: "agent",
      actorUserId: INPUT.actorUserId,
      organizationId: INPUT.organizationId,
      projectId: INPUT.projectId,
      segmentId: INPUT.translationKeyId,
      sourcePath: "locales/en.json",
      targetLocale: INPUT.targetLocale,
    });
  });
});

describe("Markdown that the lists return", () => {
  const marker = "\u001eHLMDPH_818ACB1D3514_0\u001f";
  const sourceText = `Use the ${marker} tag.`;
  const targetText = "ใช้แท็ก `hreflang` ครับ";
  const passed = { checks: [{ id: "format-parity", status: "pass" }] };
  const failed = { checks: [{ id: "format-placeholder-mismatch", status: "fail" }] };

  function stubFile(sourcePath: string, target?: string) {
    getSegmentDetailMock.mockResolvedValue({
      segment: { sourcePath, sourceText },
      target: target === undefined ? null : { text: target, status: "needs_review" },
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    validateSegmentMock.mockReset();
    isLockedMock.mockResolvedValue(false);
    getMessageFormatMock.mockResolvedValue("auto");
    findMustFixMock.mockResolvedValue(null);
    saveTranslationMock.mockImplementation(async ({ text }: { text: string }) => ({
      text,
      updatedAt: new Date("2026-10-11T00:00:00.000Z"),
    }));
    updateStatusMock.mockResolvedValue({ text: targetText, status: "approved" });
  });

  it("saves and approves it when it stands for the source's markers", async () => {
    stubFile("blog/seo.md", targetText);
    validateSegmentMock.mockResolvedValue(passed);

    expect(await updateMcpTranslation({ ...INPUT, targetText })).toMatchObject({
      ok: true,
      value: { targetText },
    });
    expect(await setMcpTranslationStatus({ ...INPUT, status: "approved" })).toMatchObject({
      ok: true,
    });
    expect(validateSegmentMock).toHaveBeenCalledWith(
      expect.objectContaining({ sourceText, targetText, sourcePath: "blog/seo.md" }),
      expect.anything(),
    );
  });

  it("still refuses a translation without the markup, and gives the marker to copy", async () => {
    stubFile("blog/seo.md");
    validateSegmentMock.mockResolvedValue(failed);

    expect(await updateMcpTranslation({ ...INPUT, targetText: "ใช้แท็ก" })).toMatchObject({
      ok: false,
      error: "invalid_translation",
      issues: [{ kind: "missing-token", tokens: ["MD#0"] }],
      message: expect.stringContaining("missingMarkers"),
      missingMarkers: [marker],
    });
    expect(saveTranslationMock).not.toHaveBeenCalled();
  });

  it("needs the marker itself where go-svc does not compare Markdown", async () => {
    stubFile("lang/en-US.json");
    validateSegmentMock.mockResolvedValue(passed);

    expect(await updateMcpTranslation({ ...INPUT, targetText })).toMatchObject({
      ok: false,
      missingMarkers: [marker],
    });
    expect(validateSegmentMock).not.toHaveBeenCalled();
  });

  it("does not let the markup hide a missing placeholder", async () => {
    getSegmentDetailMock.mockResolvedValue({
      segment: { sourcePath: "blog/seo.md", sourceText: `${sourceText} {name}` },
    });
    validateSegmentMock.mockResolvedValue(passed);

    expect(await updateMcpTranslation({ ...INPUT, targetText })).toMatchObject({ ok: false });
    expect(saveTranslationMock).not.toHaveBeenCalled();
  });

  it("saves nothing when the check cannot run", async () => {
    stubFile("blog/seo.md");
    validateSegmentMock.mockRejectedValue(new Error("connection refused"));

    expect(await updateMcpTranslation({ ...INPUT, targetText })).toMatchObject({
      ok: false,
      error: "qa_check_unavailable",
    });
    expect(saveTranslationMock).not.toHaveBeenCalled();
  });
});

describe("setMcpTranslationStatus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isLockedMock.mockResolvedValue(false);
    updateStatusMock.mockResolvedValue({
      text: "Bonjour",
      status: "approved",
    });
  });

  it("rejects approval when the stored target is empty", async () => {
    stubSegment("Hello", "   ");
    getMessageFormatMock.mockResolvedValue("auto");

    const result = await setMcpTranslationStatus({
      ...INPUT,
      status: "approved",
    });

    expect(result).toEqual({
      ok: false,
      error: "invalid_translation",
      issues: [{ kind: "empty-target" }],
      message: "The translation is empty",
    });
    expect(getMessageFormatMock).not.toHaveBeenCalled();
    expect(updateStatusMock).not.toHaveBeenCalled();
  });

  it("rejects approval when the stored target drops a required placeholder", async () => {
    stubSegment("Hello {{name}}", "Bonjour");
    getMessageFormatMock.mockResolvedValue("i18next");

    const result = await setMcpTranslationStatus({
      ...INPUT,
      status: "approved",
    });

    expect(result).toMatchObject({
      ok: false,
      error: "invalid_translation",
      issues: [expect.objectContaining({ kind: "missing-token", tokens: ["{{name}}"] })],
    });
    expect(updateStatusMock).not.toHaveBeenCalled();
  });

  it("still allows reject or needs_review on an empty stored target", async () => {
    stubSegment("Hello", "");
    updateStatusMock.mockResolvedValue({
      text: "",
      status: "rejected",
    });

    const result = await setMcpTranslationStatus({
      ...INPUT,
      status: "rejected",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        targetText: "",
        status: "rejected",
        sourcePath: "locales/en.json",
      },
    });
    expect(getMessageFormatMock).not.toHaveBeenCalled();
    expect(updateStatusMock).toHaveBeenCalledOnce();
  });

  it("approves a valid stored target", async () => {
    stubSegment("Hello {{name}}", "Bonjour {{name}}");
    getMessageFormatMock.mockResolvedValue("i18next");
    updateStatusMock.mockResolvedValue({
      text: "Bonjour {{name}}",
      status: "approved",
    });

    const result = await setMcpTranslationStatus({
      ...INPUT,
      status: "approved",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        targetText: "Bonjour {{name}}",
        status: "approved",
        sourcePath: "locales/en.json",
      },
    });
    expect(updateStatusMock).toHaveBeenCalledWith({
      organizationId: INPUT.organizationId,
      projectId: INPUT.projectId,
      translationKeyId: INPUT.translationKeyId,
      targetLocale: INPUT.targetLocale,
      status: "approved",
      keepApproved: false,
      actorUserId: INPUT.actorUserId,
      actor: { actorCredentialId: null, actorKind: "agent", actorUserId: INPUT.actorUserId },
    });
  });
});

describe("must-fix QA checks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isLockedMock.mockResolvedValue(false);
    getSegmentDetailMock.mockResolvedValue({
      segment: { sourcePath: "locales/en.json", sourceText: "Save", maxLength: 5 },
      target: { text: "Enregistrer", status: "needs_review" },
    });
    findMustFixMock.mockResolvedValue({ checkType: "length", message: "Too long." });
  });

  it.each([true, false])("refuses to save text that fails one (approve: %s)", async (approve) => {
    const result = await updateMcpTranslation({ ...INPUT, targetText: "Enregistrer", approve });

    expect(result).toEqual({ ok: false, error: "qa_must_fix_failed", message: "Too long." });
    expect(findMustFixMock).toHaveBeenCalledWith(
      expect.objectContaining({ targetText: "Enregistrer", targetLocale: "fr-FR", maxLength: 5 }),
    );
    expect(saveTranslationMock).not.toHaveBeenCalled();
  });

  it("refuses to approve saved text that fails one", async () => {
    const result = await setMcpTranslationStatus({ ...INPUT, status: "approved" });

    expect(result).toEqual({ ok: false, error: "qa_must_fix_failed", message: "Too long." });
    expect(updateStatusMock).not.toHaveBeenCalled();
  });

  it("still lets saved text that fails one be sent back", async () => {
    updateStatusMock.mockResolvedValue({ text: "Enregistrer" });

    const result = await setMcpTranslationStatus({ ...INPUT, status: "needs_review" });

    expect(result.ok).toBe(true);
    expect(findMustFixMock).not.toHaveBeenCalled();
  });

  it("changes nothing when the checks cannot run", async () => {
    findMustFixMock.mockRejectedValue(new Error("go-svc is down"));

    const result = await updateMcpTranslation({ ...INPUT, targetText: "Sauver", approve: true });

    expect(result).toMatchObject({ ok: false, error: "qa_check_unavailable" });
    expect(saveTranslationMock).not.toHaveBeenCalled();
  });
});
