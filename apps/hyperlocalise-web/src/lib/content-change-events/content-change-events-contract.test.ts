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
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { WEBHOOK_EVENT_TYPES } from "@/lib/outbound-webhooks/webhook-event-types";

import {
  CONTENT_CHANGE_EVENT_TYPES,
  toContentChangeEventPayload,
  type ContentChangeEventRecord,
} from "./content-change-events-contract";
import { reachedContentProgress } from "./content-progress";

const base: ContentChangeEventRecord = {
  id: "evt-1",
  organizationId: "org-1",
  projectId: "proj-1",
  type: "translation.approved",
  branchName: "main",
  fileId: "file-1",
  fileVersionId: null,
  locale: "fr",
  entityIds: ["tr-1", "tr-2"],
  stringIds: ["key-1", "key-2"],
  occurredAt: new Date("2026-12-13T00:00:00.000Z"),
};

describe("toContentChangeEventPayload", () => {
  it("pairs each translation with its string", () => {
    expect(toContentChangeEventPayload(base)).toEqual({
      id: "evt-1",
      type: "translation.approved",
      createdAt: "2026-12-13T00:00:00.000Z",
      data: {
        project: { id: "proj-1", branch: "main" },
        file: { id: "file-1" },
        locale: "fr",
        translations: [
          { id: "tr-1", stringId: "key-1" },
          { id: "tr-2", stringId: "key-2" },
        ],
      },
    });
  });

  it("lists strings, and leaves out what an event does not have", () => {
    expect(
      toContentChangeEventPayload({
        ...base,
        type: "string.deleted",
        fileId: null,
        locale: null,
        entityIds: ["key-1"],
        stringIds: [],
      }).data,
    ).toEqual({ project: { id: "proj-1", branch: "main" }, strings: [{ id: "key-1" }] });
  });

  it("names the file version of an upload and nothing else on progress events", () => {
    expect(
      toContentChangeEventPayload({
        ...base,
        type: "source_file.uploaded",
        fileVersionId: "ver-1",
        locale: null,
        entityIds: [],
        stringIds: [],
      }).data,
    ).toEqual({
      project: { id: "proj-1", branch: "main" },
      file: { id: "file-1", versionId: "ver-1" },
    });
    expect(
      toContentChangeEventPayload({ ...base, type: "project.approved", fileId: null }).data,
    ).toEqual({ project: { id: "proj-1", branch: "main" }, locale: "fr" });
  });

  it("matches the Go event type list", () => {
    const go = readFileSync(
      join(process.cwd(), "../../internal/webhookendpoint/webhookendpoint.go"),
      "utf8",
    );
    for (const type of WEBHOOK_EVENT_TYPES) {
      expect(go).toContain(`"${type}"`);
    }
    expect(CONTENT_CHANGE_EVENT_TYPES).toHaveLength(10);
  });
});

describe("reachedContentProgress", () => {
  const counts = (translated: number, approved: number) => ({ total: 2, translated, approved });

  it("reports a locale reaching 100% once", () => {
    expect(
      reachedContentProgress({
        fileScope: true,
        counts: counts(2, 0),
        wasTranslated: false,
        wasApproved: false,
      }).events,
    ).toEqual(["file.translated"]);
    expect(
      reachedContentProgress({
        fileScope: true,
        counts: counts(2, 0),
        wasTranslated: true,
        wasApproved: false,
      }).events,
    ).toEqual([]);
    expect(
      reachedContentProgress({
        fileScope: false,
        counts: counts(2, 2),
        wasTranslated: true,
        wasApproved: false,
      }).events,
    ).toEqual(["project.approved"]);
  });

  it("never calls an empty scope complete", () => {
    expect(
      reachedContentProgress({
        fileScope: true,
        counts: { total: 0, translated: 0, approved: 0 },
        wasTranslated: false,
        wasApproved: false,
      }),
    ).toEqual({ translated: false, approved: false, events: [] });
  });
});
