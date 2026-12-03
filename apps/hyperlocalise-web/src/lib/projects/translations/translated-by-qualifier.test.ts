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

import { parseQueueFilterQualifier } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import {
  isTranslatedByQualifier,
  parseTranslatedByQualifier,
  translatedByJobQualifier,
  translatedByMemberQualifier,
} from "./translated-by-qualifier";

const userId = "0f6b6c3e-4d1a-4c3b-9a55-1f2e3d4c5b6a";

describe("translated-by qualifiers", () => {
  it("parses the agent, members and jobs", () => {
    expect(parseTranslatedByQualifier(" agent ")).toEqual({ kind: "agent" });
    expect(parseTranslatedByQualifier(translatedByMemberQualifier(userId.toUpperCase()))).toEqual({
      kind: "member",
      userId,
    });
    expect(parseTranslatedByQualifier(translatedByJobQualifier("job_abc-1"))).toEqual({
      kind: "job",
      jobId: "job_abc-1",
    });
  });

  it("rejects other values", () => {
    expect(isTranslatedByQualifier("user:not-a-uuid")).toBe(false);
    expect(isTranslatedByQualifier("job:")).toBe(false);
    expect(isTranslatedByQualifier("job:bad id;")).toBe(false);
    expect(isTranslatedByQualifier("machine")).toBe(false);
    expect(isTranslatedByQualifier(undefined)).toBe(false);
  });

  it("is kept by the shared queue qualifier parser", () => {
    expect(parseQueueFilterQualifier(`user:${userId}`)).toBe(`user:${userId}`);
    expect(parseQueueFilterQualifier("job:job_1")).toBe("job:job_1");
    expect(parseQueueFilterQualifier("user:nope")).toBeUndefined();
  });
});
