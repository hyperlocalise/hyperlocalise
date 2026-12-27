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
import { is, SQL, StringChunk } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vite-plus/test";

import {
  nativeQueueFilterCondition,
  nativeQueueFilterTimeZone,
} from "./native-content-editor-queue-filter";

function renderSql(fragment: SQL): string {
  return fragment.queryChunks
    .map((chunk) => {
      if (typeof chunk === "string") return chunk;
      if (is(chunk, StringChunk)) return chunk.value.join("");
      if (is(chunk, SQL)) return renderSql(chunk);
      if (chunk && typeof chunk === "object" && "value" in chunk) {
        const value = (chunk as { value: unknown }).value;
        return typeof value === "string" ? `'${value}'` : String(value);
      }
      return "";
    })
    .join("");
}

function filterSql(input: Parameters<typeof nativeQueueFilterCondition>[0]) {
  const condition = nativeQueueFilterCondition(input);
  expect(condition).toBeDefined();
  return renderSql(condition!);
}

describe("nativeQueueFilterCondition", () => {
  const scope = {
    organizationId: "org",
    projectId: "project",
    targetLocale: "fr",
  };

  it("lists the strings changed since the last sync on the asked branch", () => {
    const sqlText = filterSql({
      ...scope,
      queueFilter: "changed_since_sync",
      branch: "feature",
    });
    expect(sqlText).toContain("from project_content_sync_runs r");
    expect(sqlText).toContain("vf.branch_name = feature");
    expect(sqlText).not.toContain("branch_name = main");
  });

  it("includes native string entries in the plain string-type filter", () => {
    const sqlText = filterSql({
      ...scope,
      advancedFilter: { stringType: "plain" },
    });

    expect(sqlText).toContain("'text'");
    expect(sqlText).toContain("'plain'");
    expect(sqlText).toContain("'string'");
  });

  it("matches ICU plurals and messages that ingestion stored as plain strings", () => {
    const plural = filterSql({ ...scope, advancedFilter: { stringType: "plural" } });
    expect(plural).toContain("= 'plural' or");
    expect(plural).toContain("~*");
    expect(plural).toContain("(plural|selectordinal)");
    // Argument names as icuparser reads them, such as `item-count` or `$count`.
    expect(plural).toContain("{\\s*[^[:space:],{}]+\\s*,");

    const icu = filterSql({ ...scope, advancedFilter: { stringType: "icu" } });
    expect(icu).toContain("= 'icu' or");
    expect(icu).toContain("(plural|selectordinal|select|number|date|time)");

    const plain = filterSql({ ...scope, advancedFilter: { stringType: "plain" } });
    expect(plain).toContain("and not");
    expect(plain).toContain("(plural|selectordinal|select|number|date|time)");
  });

  it("returns no condition for all or unknown preset filters", () => {
    expect(nativeQueueFilterCondition({ ...scope, queueFilter: "all" })).toBeUndefined();
    expect(nativeQueueFilterCondition(scope)).toBeUndefined();
  });

  it("scopes qa_issues to the latest succeeded run and optional check type", () => {
    const sqlText = filterSql({ ...scope, queueFilter: "qa_issues" });
    expect(sqlText).toContain("exists (");
    expect(sqlText).toContain("'open'");
    expect(sqlText).toContain("'succeeded'");
    expect(sqlText).toContain("desc nulls last");
    expect(sqlText).toContain("limit 1");
    expect(sqlText).not.toContain("spelling");

    const spelling = filterSql({
      ...scope,
      queueFilter: "qa_issues",
      queueFilterQualifier: "spelling",
    });
    expect(spelling).toContain("spelling");

    const invalidQualifier = filterSql({
      ...scope,
      queueFilter: "qa_issues",
      queueFilterQualifier: "not-a-check",
    });
    expect(invalidQualifier).not.toContain("not-a-check");
    expect(invalidQualifier).toContain("'succeeded'");
  });

  it("limits machine_translated to known provenances and ignores unknown qualifiers", () => {
    const sqlText = filterSql({ ...scope, queueFilter: "machine_translated" });
    expect(sqlText).toContain("translation_job");
    expect(sqlText).toContain("agent");
    expect(sqlText).toContain("import");

    const agentOnly = filterSql({
      ...scope,
      queueFilter: "machine_translated",
      queueFilterQualifier: "agent",
    });
    expect(agentOnly).toContain("agent");
    expect(agentOnly).not.toContain("translation_job");
    expect(agentOnly).not.toContain("import");

    const unknown = filterSql({
      ...scope,
      queueFilter: "machine_translated",
      queueFilterQualifier: "human",
    });
    expect(unknown).toContain("translation_job");
    expect(unknown).toContain("agent");
    expect(unknown).toContain("import");
    expect(unknown).not.toContain("human");
  });

  it("filters origin to a labelled translation and ignores unknown qualifiers", () => {
    const anyOrigin = filterSql({ ...scope, queueFilter: "origin" });
    expect(anyOrigin).toContain("exists (");
    expect(anyOrigin).toContain("trim(");
    expect(anyOrigin).not.toContain("machine_post_edited");
    expect(anyOrigin).not.toContain("unknown");

    const postEdited = filterSql({
      ...scope,
      queueFilter: "origin",
      queueFilterQualifier: "machine_post_edited",
    });
    expect(postEdited).toContain("machine_post_edited");

    const invalidQualifier = filterSql({
      ...scope,
      queueFilter: "origin",
      queueFilterQualifier: "translation_job",
    });
    expect(invalidQualifier).not.toContain("translation_job");
    expect(invalidQualifier).not.toContain("machine_post_edited");
  });

  it("filters translated_by through the revision that wrote the current text", () => {
    const anyAuthor = filterSql({ ...scope, queueFilter: "translated_by" });
    expect(anyAuthor).toContain("exists (");
    expect(anyAuthor).not.toContain("project_translation_revisions");

    const userId = "0f6b6c3e-4d1a-4c3b-9a55-1f2e3d4c5b6a";
    const member = filterSql({
      ...scope,
      queueFilter: "translated_by",
      queueFilterQualifier: `user:${userId}`,
    });
    expect(member).toContain("project_translation_revisions");
    expect(member).toContain("a.actor_kind = 'user'");
    expect(member).toContain("a.actor_user_id =");
    expect(member).toContain("::uuid");

    const agent = filterSql({
      ...scope,
      queueFilter: "translated_by",
      queueFilterQualifier: "agent",
    });
    expect(agent).toContain("a.actor_kind = 'agent'");

    const job = filterSql({
      ...scope,
      queueFilter: "translated_by",
      queueFilterQualifier: "job:job_1",
    });
    expect(job).toContain("a.source_job_id =");
    expect(job).not.toContain("a.actor_kind = 'agent'");

    const invalid = filterSql({
      ...scope,
      queueFilter: "translated_by",
      queueFilterQualifier: "user:nope",
    });
    expect(invalid).not.toContain("project_translation_revisions");
  });

  it("adds the quick filters held as advanced fields to a status", () => {
    const sql = filterSql({
      ...scope,
      queueFilter: "needs_review",
      advancedFilter: {
        queries: "context_request",
        translatedBy: "agent",
        origin: "any",
        machineTranslated: "agent",
      },
    });
    for (const [queueFilter, queueFilterQualifier] of [
      ["needs_review", undefined],
      ["has_issues", "context_request"],
      ["translated_by", "agent"],
      ["origin", undefined],
      ["machine_translated", "agent"],
    ] as const) {
      expect(sql).toContain(filterSql({ ...scope, queueFilter, queueFilterQualifier }));
    }
  });

  it("finds the queries of the language and those for all languages of the string", () => {
    const condition = nativeQueueFilterCondition({ ...scope, queueFilter: "has_issues" })!;
    expect(new PgDialect().sqlToQuery(condition).sql.replaceAll('"', "")).toMatch(
      /\(issue_sheet_issues\.target_locale in \(\$\d+\) or \(issue_sheet_issues\.target_locale is null and issue_sheet_issues\.translation_key_id is not null\)\)/,
    );
  });

  it("builds comment presence SQL for the preset and advanced without invert", () => {
    const withComments = filterSql({ ...scope, queueFilter: "with_comments" });
    expect(withComments).toContain("exists (");
    expect(withComments.trimStart()).not.toMatch(/^not\b/);

    const withoutComments = filterSql({
      ...scope,
      advancedFilter: { comments: "without" },
    });
    expect(withoutComments.trimStart()).toMatch(/^not\s+exists\b/);
  });

  it("looks for a text in comments, with its wildcards as plain characters", () => {
    const query = new PgDialect().sqlToQuery(
      nativeQueueFilterCondition({
        ...scope,
        advancedFilter: { commentText: "100% sure_" },
      })!,
    );
    expect(query.sql).toContain("project_translation_comments");
    expect(query.sql).toContain("linked_comment_id");
    expect(query.params).toContain("%100\\% sure\\_%");
    // The addresses of pictures and mentions are left out.
    expect(query.params).toContain("\\]\\((mention:|/api/orgs/)[^)]*\\)");
  });

  it("inverts qa_issues for advanced without and keeps the latest-run subquery", () => {
    const withoutQa = filterSql({
      ...scope,
      advancedFilter: { qaIssues: "without" },
    });
    expect(withoutQa.trimStart()).toMatch(/^not\s+exists\b/);
    expect(withoutQa).toContain("'succeeded'");
    expect(withoutQa).toContain("desc nulls last");
    expect(withoutQa).toContain("limit 1");
  });

  it("filters screenshot coverage states through manual and automatic bindings", () => {
    const covered = filterSql({ ...scope, advancedFilter: { screenshots: "with" } });
    expect(covered.trimStart()).toMatch(/^exists\b/);
    expect(covered).toMatch(/\bmanual\b/);
    expect(covered).not.toMatch(/\bauto\b/);

    const uncovered = filterSql({ ...scope, advancedFilter: { screenshots: "without" } });
    expect(uncovered.trimStart()).toMatch(/^not\s+exists\b/);
    expect(uncovered).not.toMatch(/\b(manual|auto)\b/);

    const autoOnly = filterSql({ ...scope, advancedFilter: { screenshots: "auto_only" } });
    expect(autoOnly.trimStart()).toMatch(/^exists\b/);
    expect(autoOnly).toMatch(/\bauto\b[\s\S]*\band not exists\b[\s\S]*\bmanual\b/);
  });

  it("filters hidden vs visible keys without binding a locale", () => {
    expect(filterSql({ ...scope, queueFilter: "not_hidden" })).toContain("false");
    expect(filterSql({ ...scope, queueFilter: "hidden" })).toContain("true");
  });

  it("counts a rejected text as no translation", () => {
    for (const filter of [
      { queueFilter: "untranslated" as const },
      { advancedFilter: { translationStatus: "untranslated" as const } },
      { advancedFilter: { translationStatus: "translated" as const } },
      { advancedFilter: { translationStatus: "partially_translated" as const } },
    ]) {
      expect(filterSql({ ...scope, ...filter })).toContain("!= 'rejected'");
    }
    expect(filterSql({ ...scope, queueFilter: "needs_review" })).not.toContain("rejected");
  });

  it("excludes hidden strings from untranslated filters unless hidden is requested", () => {
    expect(filterSql({ ...scope, queueFilter: "untranslated" })).toContain("= false");
    expect(
      filterSql({ ...scope, advancedFilter: { translationStatus: "untranslated" } }),
    ).toContain("= false");

    const hiddenPreset = filterSql({
      ...scope,
      queueFilter: "hidden",
      advancedFilter: { translationStatus: "untranslated" },
    });
    expect(hiddenPreset).toContain("= true");
    expect(hiddenPreset).not.toContain("= false");

    const hiddenAdvanced = filterSql({
      ...scope,
      advancedFilter: { translationStatus: "untranslated", visibility: "hidden" },
    });
    expect(hiddenAdvanced).toContain("= true");
    expect(hiddenAdvanced).not.toContain("= false");

    const untranslatedPresetHiddenAdv = filterSql({
      ...scope,
      queueFilter: "untranslated",
      advancedFilter: { visibility: "hidden" },
    });
    expect(untranslatedPresetHiddenAdv).toContain("= true");
    expect(untranslatedPresetHiddenAdv).not.toContain("= false");
  });
});

describe("nativeQueueFilterCondition key tags and key jobs", () => {
  const scope = { organizationId: "org", projectId: "project", targetLocale: "fr" };

  it("matches tags as labels and scopes a key job to its visible strings", () => {
    const sqlText = filterSql({
      ...scope,
      advancedFilter: {
        includeLabelMode: "include_any",
        includeLabelIds: ["checkout"],
        excludeLabelIds: ["old"],
        jobId: "job_1",
      },
    });

    expect(sqlText).toContain("&& array[checkout]::text[]");
    expect(sqlText).toContain("not (");
    expect(sqlText).toContain("@> array[old]::text[]");
    expect(sqlText).toContain("job_1");
    expect(sqlText).toContain("= false");
  });

  it("keeps hidden strings of a key job when the hidden quick filter is chosen", () => {
    const sqlText = filterSql({
      ...scope,
      queueFilter: "hidden",
      advancedFilter: { jobId: "job_1" },
    });
    expect(sqlText).toContain("= true");
    expect(sqlText).not.toContain("= false");
  });

  it("keeps hidden strings of a key job when they are asked for", () => {
    const sqlText = filterSql({
      ...scope,
      advancedFilter: { jobId: "job_1", visibility: "hidden" },
    });
    expect(sqlText).toContain("= true");
    expect(sqlText).not.toContain("= false");
  });
});

describe("nativeQueueFilterCondition across languages, labels and days", () => {
  const scope = { organizationId: "org", projectId: "project", targetLocale: "fr" };

  it("counts partial statuses over every target language", () => {
    const translated = filterSql({
      ...scope,
      advancedFilter: { translationStatus: "partially_translated" },
    });
    expect(translated).toContain("jsonb_array_elements_text(p.target_locales)");
    expect(translated).toContain("between 1 and count(*) - 1");
    expect(translated).toContain("!= ''");

    const approved = filterSql({
      ...scope,
      advancedFilter: { approvalStatus: "partially_approved" },
    });
    expect(approved).toContain("between 1 and count(*) - 1");
    expect(approved).toContain("= 'approved'");
    expect(approved).not.toContain("!= 'approved'");
  });

  it("keeps not approved to the open language", () => {
    const sqlText = filterSql({ ...scope, advancedFilter: { approvalStatus: "not_approved" } });
    expect(sqlText).toContain("!= 'approved'");
    expect(sqlText).not.toContain("between 1 and count(*) - 1");
  });

  it("keeps only the keys with no tag", () => {
    expect(filterSql({ ...scope, advancedFilter: { withoutLabels: true } })).toContain(
      "cardinality(",
    );
  });

  it("counts the days in the given time zone, UTC by default", () => {
    const zoned = filterSql({
      ...scope,
      advancedFilter: { addedFrom: "2026-11-10", addedTo: "2026-11-10" },
      timeZone: "Pacific/Auckland",
    });
    expect(zoned).toContain("AT TIME ZONE Pacific/Auckland::text");
    expect(zoned).toContain("+ 1)::timestamp");

    const utc = filterSql({ ...scope, advancedFilter: { updatedFrom: "2026-11-10" } });
    expect(utc).toContain("AT TIME ZONE UTC::text");
  });

  it("joins the filters with or, but never the task", () => {
    const filters = {
      ...scope,
      queueFilter: "reviewed" as const,
      advancedFilter: { statuses: ["untranslated" as const], withoutLabels: true, jobId: "job_1" },
    };
    const render = (condition: SQL | undefined) => new PgDialect().sqlToQuery(condition!).sql;
    expect(render(nativeQueueFilterCondition(filters))).not.toContain(" or ");
    const any = render(
      nativeQueueFilterCondition({
        ...filters,
        advancedFilter: { ...filters.advancedFilter, match: "any" },
      }),
    );
    expect(any.split(" or ")).toHaveLength(3);
    expect(any).toMatch(/cardinality\([^)]*\) = 0\) and \(exists/);
  });

  it("falls back to UTC for a missing or unknown zone", () => {
    expect(nativeQueueFilterTimeZone(undefined)).toBe("UTC");
    expect(nativeQueueFilterTimeZone("Not/AZone")).toBe("UTC");
    expect(nativeQueueFilterTimeZone("Europe/Paris")).toBe("Europe/Paris");
  });
});
