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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { enqueueActivityLogEvent, enqueueActivityLogEvents } from "./activity-log-writer";
import {
  enqueueAgentTranslationActivities,
  enqueueFileJobAgentTranslationActivities,
  enqueueFileTranslationsImportedActivity,
  enqueueFileUploadedActivity,
  enqueueStringSegmentApprovedActivity,
  enqueueStringSegmentHiddenActivity,
  fileActivityFileName,
  fileActivityTargetId,
  uploadActivityActor,
} from "./file-segment-events";

const { trackMock } = vi.hoisted(() => ({
  trackMock: vi.fn(),
}));

vi.mock("./activity-log-writer", () => ({
  enqueueActivityLogEvent: vi.fn(),
  enqueueActivityLogEvents: vi.fn(),
}));

vi.mock("@/lib/analytics/server", () => ({
  serverAnalytics: { track: trackMock },
}));

import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";

const enqueueMock = vi.mocked(enqueueActivityLogEvent);

const actor = {
  actorCredentialId: null,
  actorKind: "user" as const,
  actorUserId: "user-1",
};

describe("file and segment activity helpers", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("records each language an agent job wrote, with its model and job", async () => {
    await enqueueAgentTranslationActivities({
      jobId: "job-1",
      modelId: "anthropic/claude-sonnet-5-5",
      nextStatus: "needs_review",
      organizationId: "org-1",
      projectId: "project-1",
      segmentId: "key-1",
      sourcePath: "locales/en.json",
      translations: [
        { change: "added", targetLocale: "fr-FR" },
        { change: "updated", targetLocale: "de-DE" },
      ],
    });

    const segment = {
      actorCredentialId: null,
      actorKind: "agent",
      actorUserId: null,
      eventType: "string_segment_translation_updated",
      organizationId: "org-1",
      targetId: "key-1",
      targetKind: "string_segment",
    };
    const payload = {
      fileName: "en.json",
      jobId: "job-1",
      modelId: "anthropic/claude-sonnet-5-5",
      name: "en.json",
      nextStatus: "needs_review",
      projectId: "project-1",
      segmentId: "key-1",
      sourcePath: "locales/en.json",
    };
    expect(vi.mocked(enqueueActivityLogEvents)).toHaveBeenCalledWith([
      { ...segment, payload: { ...payload, change: "added", targetLocale: "fr-FR" } },
      { ...segment, payload: { ...payload, change: "updated", targetLocale: "de-DE" } },
    ]);
  });

  it("records each string a file job wrote in one language, linked to the job", async () => {
    await enqueueFileJobAgentTranslationActivities({
      jobId: "job-1",
      modelId: null,
      nextStatus: "needs_review",
      organizationId: "org-1",
      projectId: "project-1",
      sourcePath: "locales/en.json",
      targetLocale: "de-DE",
      segments: [
        { change: "added", segmentId: "key-1" },
        { change: "updated", segmentId: "key-2" },
      ],
    });

    const event = (segmentId: string, change: string) => ({
      actorCredentialId: null,
      actorKind: "agent",
      actorUserId: null,
      eventType: "string_segment_translation_updated",
      organizationId: "org-1",
      payload: {
        change,
        fileName: "en.json",
        jobId: "job-1",
        name: "en.json",
        nextStatus: "needs_review",
        projectId: "project-1",
        segmentId,
        sourcePath: "locales/en.json",
        targetLocale: "de-DE",
      },
      targetId: segmentId,
      targetKind: "string_segment",
    });
    expect(vi.mocked(enqueueActivityLogEvents)).toHaveBeenCalledWith([
      event("key-1", "added"),
      event("key-2", "updated"),
    ]);
  });

  it("enqueues nothing when a file job changed no strings", async () => {
    await enqueueFileJobAgentTranslationActivities({
      jobId: "job-1",
      modelId: null,
      nextStatus: "needs_review",
      organizationId: "org-1",
      projectId: "project-1",
      sourcePath: "locales/en.json",
      targetLocale: "de-DE",
      segments: [],
    });

    expect(vi.mocked(enqueueActivityLogEvents)).not.toHaveBeenCalled();
  });

  it("derives a stable file target from project and path", () => {
    expect(fileActivityFileName("./locales/en.json")).toBe("en.json");
    expect(fileActivityTargetId("project-1", "./locales/en.json")).toBe(
      "project-1:locales/en.json",
    );
  });

  it("records a file upload without linguistic content", async () => {
    await enqueueFileUploadedActivity({
      ...actor,
      organizationId: "org-1",
      projectId: "project-1",
      sourcePath: "locales/en.json",
      storedFileId: "file-1",
      versionId: "version-1",
    });

    expect(enqueueMock).toHaveBeenCalledWith({
      ...actor,
      eventType: "file_uploaded",
      organizationId: "org-1",
      payload: {
        fileName: "en.json",
        name: "en.json",
        projectId: "project-1",
        sourcePath: "locales/en.json",
        storedFileId: "file-1",
        versionId: "version-1",
      },
      targetId: "project-1:locales/en.json",
      targetKind: "file",
    });
    expect(JSON.stringify(enqueueMock.mock.calls)).not.toContain("sourceText");
    expect(JSON.stringify(enqueueMock.mock.calls)).not.toContain("targetText");
    expect(trackMock).toHaveBeenCalledWith(PRODUCT_USAGE_ANALYTICS_EVENTS.fileUploaded, {
      status: "created",
      source: "web",
    });
  });

  it("records a translation import against the file", async () => {
    await enqueueFileTranslationsImportedActivity({
      ...actor,
      organizationId: "org-1",
      projectId: "project-1",
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
    });

    expect(enqueueMock).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: "file_translations_imported",
        payload: expect.objectContaining({
          fileName: "en.json",
          targetLocale: "fr-FR",
        }),
        targetKind: "file",
      }),
    );
  });

  it("records segment approval and hide batches with opaque identifiers", async () => {
    await enqueueStringSegmentApprovedActivity({
      ...actor,
      organizationId: "org-1",
      projectId: "project-1",
      segmentId: "segment-1",
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
    });
    await enqueueStringSegmentHiddenActivity({
      ...actor,
      isHidden: true,
      itemCount: 4,
      organizationId: "org-1",
      projectId: "project-1",
      segmentId: "segment-1",
      segmentIds: ["segment-1", "segment-2", " segment-2 ", "segment-3", "segment-4"],
      sourcePath: "locales/en.json",
    });

    expect(enqueueMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        eventType: "string_segment_approved",
        payload: expect.objectContaining({
          segmentId: "segment-1",
          targetLocale: "fr-FR",
        }),
        targetId: "segment-1",
        targetKind: "string_segment",
      }),
    );
    expect(enqueueMock.mock.calls[0]?.[0]?.payload).not.toHaveProperty("segmentIds");
    expect(enqueueMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        eventType: "string_segment_hidden",
        payload: expect.objectContaining({
          itemCount: 4,
          segmentId: "segment-1",
          segmentIds: ["segment-1", "segment-2", "segment-3", "segment-4"],
        }),
        targetId: "segment-1",
      }),
    );
  });

  it("maps API uploads to api_key actors", () => {
    expect(
      uploadActivityActor({
        actorUserId: "user-1",
        uploadedByApiKeyId: "key-1",
      }),
    ).toEqual({
      actorCredentialId: "key-1",
      actorKind: "api_key",
      actorUserId: "user-1",
    });
  });
});
