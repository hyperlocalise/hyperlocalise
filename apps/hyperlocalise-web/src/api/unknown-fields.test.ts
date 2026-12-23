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
import { describe, expect, it } from "vite-plus/test";

import { publicJobTemplateApplyBodySchema } from "@/api/routes/job-template/job-template.schema";
import { createPublicJobBodySchema } from "@/api/routes/public-jobs/public-jobs.schema";
import { unknownFieldPaths } from "@/api/unknown-fields";

function unknownFields(result: {
  success: boolean;
  error?: Parameters<typeof unknownFieldPaths>[0];
}) {
  expect(result.success).toBe(false);
  return unknownFieldPaths(result.error!);
}

describe("unknownFieldPaths", () => {
  it("names unknown fields at the top level and inside nested inputs", () => {
    const result = createPublicJobBodySchema.safeParse({
      type: "keys",
      projectId: "project_123",
      customFields: { market: "DE" },
      keysInput: {
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        keys: ["checkout"],
        notes: "x",
      },
    });

    expect(unknownFields(result)).toEqual(["keysInput.notes", "customFields"]);
  });

  it("names unknown fields inside a union, such as an assignee", () => {
    const result = createPublicJobBodySchema.safeParse({
      type: "file",
      projectId: "project_123",
      assignees: [{ email: "reviewer@example.com", phone: "123" }],
      fileInput: {
        sourceFileId: "file_1",
        fileFormat: "json",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        step: "proofread",
      },
    });

    expect(unknownFields(result)).toEqual(["assignees.0.phone"]);
  });

  it("keeps the input's own checks", () => {
    const result = createPublicJobBodySchema.safeParse({
      type: "keys",
      projectId: "project_123",
      keysInput: { sourceLocale: "en-US", targetLocales: ["fr-FR"], keys: ["a"], tags: ["b"] },
    });

    expect(unknownFields(result)).toEqual([]);
    expect(result.error?.issues[0]?.message).toBe(
      "Pick strings with one of stringIds, keys, tags, sourceFileIds, or sourceVersionIds",
    );
  });

  it("refuses unknown fields when applying a job template", () => {
    const result = publicJobTemplateApplyBodySchema.safeParse({
      projectId: "project_123",
      sourceFileIds: ["file_1"],
      customFields: { market: "DE" },
      steps: { pe: { assignment: { mode: "unassigned" }, note: "x" } },
    });

    expect(unknownFields(result)).toEqual(["steps.pe.note", "customFields"]);
  });
});
