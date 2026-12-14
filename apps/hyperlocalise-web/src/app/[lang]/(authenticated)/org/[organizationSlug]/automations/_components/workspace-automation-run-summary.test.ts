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

import {
  humanizeRunSummaryKey,
  isIsoDateTime,
  isMarkdownField,
  resolveRunHeadline,
  resolveRunReport,
  runHasDetails,
} from "./workspace-automation-run-summary";

describe("humanizeRunSummaryKey", () => {
  it("reads camel case and snake case keys as words", () => {
    expect(humanizeRunSummaryKey("createNativeTmsJob")).toBe("Create native tms job");
    expect(humanizeRunSummaryKey("create_native_tms_job")).toBe("Create native tms job");
    expect(humanizeRunSummaryKey("total")).toBe("Total");
  });
});

describe("resolveRunHeadline", () => {
  it("prefers the error message", () => {
    expect(
      resolveRunHeadline({
        error: { message: "Model response did not call create_issue." },
        outputSummary: { step: { summary: "Listed issues" } },
      }),
    ).toBe("Model response did not call create_issue.");
  });

  it("finds the first readable sentence at any depth", () => {
    expect(
      resolveRunHeadline({
        error: null,
        outputSummary: {
          orchestratorEnqueuedAt: "2026-10-05T12:40:37.831Z",
          orchestratorStepResults: { use_github_repository: { digest: "No output." } },
        },
      }),
    ).toBe("No output.");
    expect(
      resolveRunHeadline({ error: null, outputSummary: { issues: [{ title: "README added" }] } }),
    ).toBe("README added");
  });

  it("strips markdown so the row reads as one line of plain text", () => {
    expect(
      resolveRunHeadline({
        error: null,
        outputSummary: {
          summary:
            "## Repository Overview\n`acme/app` holds **interface** catalogs.\n\n### P0 — Critical\n- None.",
        },
      }),
    ).toBe("Repository Overview acme/app holds interface catalogs. P0 — Critical None.");
  });

  it("returns null when nothing is written for a reader", () => {
    expect(resolveRunHeadline({ error: null, outputSummary: { validatedFiles: 12 } })).toBeNull();
    expect(resolveRunHeadline({ error: null, outputSummary: { summary: { open: 0 } } })).toBeNull();
  });
});

describe("resolveRunReport", () => {
  it("returns the first top-level prose field with its key", () => {
    expect(
      resolveRunReport({ orchestratorEnqueuedAt: "x", summary: "  ## Overview\nDone.  " }),
    ).toEqual({ key: "summary", markdown: "## Overview\nDone." });
    expect(resolveRunReport({ digest: "No output." })).toEqual({
      key: "digest",
      markdown: "No output.",
    });
  });

  it("ignores nested prose, titles, blank strings and non-strings", () => {
    expect(resolveRunReport({ step: { summary: "Nested" } })).toBeNull();
    expect(resolveRunReport({ title: "README added" })).toBeNull();
    expect(resolveRunReport({ summary: "   " })).toBeNull();
    expect(resolveRunReport({ summary: { open: 0 } })).toBeNull();
  });
});

describe("isMarkdownField", () => {
  it("accepts prose fields that use markdown syntax", () => {
    expect(isMarkdownField("digest", "# Digest\n\n- No findings.")).toBe(true);
    expect(isMarkdownField("summary", "Added `dialog.result.test`.")).toBe(true);
  });

  it("rejects plain prose, other keys and non-strings", () => {
    expect(isMarkdownField("digest", "  No changes.\nAll good.  ")).toBe(false);
    expect(isMarkdownField("digest", "")).toBe(false);
    expect(isMarkdownField("branch", "# master")).toBe(false);
    expect(isMarkdownField("jobId", "job_2026_01")).toBe(false);
    expect(isMarkdownField("summary", { open: 0 })).toBe(false);
  });
});

describe("runHasDetails", () => {
  it("is false only when both the summary and the error are empty", () => {
    expect(runHasDetails({ error: null, outputSummary: {} })).toBe(false);
    expect(runHasDetails({ error: { message: "x" }, outputSummary: {} })).toBe(true);
    expect(runHasDetails({ error: null, outputSummary: { a: 1 } })).toBe(true);
  });
});

describe("isIsoDateTime", () => {
  it("accepts full timestamps only", () => {
    expect(isIsoDateTime("2026-10-05T12:40:37.831Z")).toBe(true);
    expect(isIsoDateTime("2026-10-05")).toBe(false);
    expect(isIsoDateTime("job_2026")).toBe(false);
  });
});
