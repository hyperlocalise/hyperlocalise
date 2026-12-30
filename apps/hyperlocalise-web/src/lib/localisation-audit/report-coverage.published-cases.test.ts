import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

import { asPublishedLocalisationAudit } from "./report-coverage";
import type { LocalisationAuditReport, LocalisationAuditTeaser } from "./types";

type PublishedCases = {
  blocked: { errorCode: string; errorMessage: string };
  cases: {
    name: string;
    status: string;
    report: LocalisationAuditReport | null;
    published: string;
  }[];
};

// go-svc's TestLocalisationAuditPublishedCases reads the same file.
const { blocked, cases } = JSON.parse(
  readFileSync(
    new URL(
      "../../../../go-svc/testdata/localisation-audits/published-cases.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as PublishedCases;

describe("published localisation audits", () => {
  it.each(cases)("$name", ({ status, report, published }) => {
    const audit = {
      status,
      report,
      score: 80,
      teaser: { score: 80 } as LocalisationAuditTeaser,
      errorCode: null,
      errorMessage: null,
    };
    expect(asPublishedLocalisationAudit(audit)).toEqual(
      published === "blocked"
        ? { status: "blocked", report: null, score: null, teaser: null, ...blocked }
        : { ...audit, status: published },
    );
  });
});
