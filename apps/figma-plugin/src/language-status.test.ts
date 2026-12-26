import { describe, expect, it } from "vite-plus/test";

import type { FigmaLocaleStatus } from "./figma-locale-status";
import { summarizeLanguageStatus } from "./language-status";

function entry(
  statuses: Array<FigmaLocaleStatus["pages"][number]["status"]>,
  isSource = false,
): FigmaLocaleStatus {
  return {
    locale: isSource ? "en" : "de-DE",
    isSource,
    pages: statuses.map((status, index) => ({ pageId: `p${index + 1}`, status })),
  };
}

describe("summarizeLanguageStatus", () => {
  it("reports source upload coverage", () => {
    expect(summarizeLanguageStatus(entry(["missing"], true), ["p1"])).toEqual({
      label: "Not uploaded",
      tone: "attention",
    });
    expect(summarizeLanguageStatus(entry(["succeeded", "missing"], true), ["p1", "p2"])).toEqual({
      label: "Uploaded on 1 of 2 pages",
      tone: "attention",
    });
    expect(summarizeLanguageStatus(entry(["succeeded"], true), ["p1"]).label).toBe("Uploaded");
  });

  it("puts failures and work in progress ahead of readiness", () => {
    expect(summarizeLanguageStatus(entry(["succeeded", "failed"]), ["p1", "p2"]).label).toBe(
      "Failed on 1 of 2 pages",
    );
    expect(summarizeLanguageStatus(entry(["running"]), ["p1"]).label).toBe("Translating");
  });

  it("separates unreviewed drafts from reviewed translations", () => {
    expect(summarizeLanguageStatus(entry(["waiting_for_review"]), ["p1"]).label).toBe(
      "Ready · not reviewed",
    );
    expect(summarizeLanguageStatus(entry(["succeeded"]), ["p1"])).toEqual({
      label: "Ready",
      tone: "ready",
    });
    expect(summarizeLanguageStatus(entry(["succeeded", "missing"]), ["p1", "p2"]).label).toBe(
      "Ready on 1 of 2 pages",
    );
  });

  it("does not call a page with untranslated strings ready", () => {
    const counted = (translatedCount: number): FigmaLocaleStatus => ({
      locale: "de-DE",
      isSource: false,
      pages: [{ pageId: "p1", status: "waiting_for_review", stringCount: 20, translatedCount }],
    });
    expect(summarizeLanguageStatus(counted(1), ["p1"])).toEqual({
      label: "Partly translated",
      tone: "progress",
    });
    expect(summarizeLanguageStatus(counted(20), ["p1"]).label).toBe("Ready · not reviewed");
  });

  it("treats a language with no data as not started, and the original as not uploaded", () => {
    expect(summarizeLanguageStatus(undefined, ["p1"]).label).toBe("Not started");
    expect(summarizeLanguageStatus(undefined, ["p1"], true).label).toBe("Not uploaded");
  });
});
