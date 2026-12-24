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

import type { OtaDistributionFormat, OtaReleaseContents } from "@/lib/database/schema/ota";

import { serializeOtaFile, toOtaPublicFormat } from "./formats";
import {
  diffOtaRelease,
  otaContentIdentity,
  otaSnapshotIdentity,
  parseOtaFileEntries,
  type OtaReviewBaseline,
} from "./release-review";
import {
  buildOtaManifestSnapshot,
  otaSnapshotContents,
  type OtaReleaseSnapshot,
  type OtaSnapshotEntries,
} from "./snapshot";

type FileSpec = {
  locale: string;
  exportPath: string;
  entries?: Array<{ key: string; text: string }>;
  excluded?: Array<{ key: string; reason: "untranslated" | "not_approved" | "source_outdated" }>;
};

function snapshot(
  format: OtaDistributionFormat,
  locales: string[],
  exportPaths: string[],
  specs: FileSpec[],
): OtaReleaseSnapshot {
  const manifest = buildOtaManifestSnapshot({
    files: exportPaths.map((exportPath) => ({
      id: exportPath,
      sourcePath: exportPath.slice(1),
      exportPath,
    })),
    locales,
    format,
    timestamp: 1,
  });
  const entries: OtaSnapshotEntries[] = specs.map((spec) => ({
    locale: spec.locale,
    exportPath: spec.exportPath,
    sourcePath: spec.exportPath.slice(1),
    fileId: spec.exportPath,
    entries: (spec.entries ?? []).map((entry) => ({ keyId: `id-${entry.key}`, ...entry })),
    excluded: (spec.excluded ?? []).map((entry) => ({ keyId: `id-${entry.key}`, ...entry })),
  }));
  return {
    manifest,
    files: entries.map((file) => ({
      relativePath: `/content/${file.locale}${file.exportPath}`,
      body: serializeOtaFile(format, file.entries, { sourcePath: file.sourcePath }),
    })),
    entries,
  };
}

function baselineOf(release: OtaReleaseSnapshot): OtaReviewBaseline {
  return {
    releaseId: "release-1",
    sequence: 1,
    releasedAt: new Date("2026-12-01T00:00:00Z"),
    manifest: { ...release.manifest, timestamp: 0 },
    contents: otaSnapshotContents(release),
  };
}

describe("parseOtaFileEntries", () => {
  const tricky = [
    { key: "padded", text: "  leading and trailing  " },
    { key: "multiline", text: "line one\nline two\n" },
    { key: "icu", text: "{count, plural, one {# item} other {# items}}" },
    { key: "rtl", text: 'مرحبا بك في <b>متجرنا</b> & "العروض"' },
    { key: "quotes", text: `He said "it's \\fine"` },
    { key: "long", text: "x".repeat(5000) },
  ];

  it.each(["json", "android_xml", "ios_strings"] as const)(
    "reads back what %s serialization wrote, byte for byte",
    (format) => {
      const body = serializeOtaFile(format, tricky).toString("utf8");
      const parsed = parseOtaFileEntries(toOtaPublicFormat(format), body);
      expect(parsed.size).toBe(tricky.length);
      for (const entry of tricky) {
        expect(parsed.get(entry.key)).toBe(entry.text);
      }
    },
  );

  it("reads an unreadable JSON body as empty", () => {
    expect(parseOtaFileEntries("json", "not json").size).toBe(0);
  });
});

describe("diffOtaRelease", () => {
  it("finds no change in an Android file that is released again as it was", () => {
    const release = snapshot(
      "android_xml",
      ["fr-FR"],
      ["/strings.xml"],
      [
        {
          locale: "fr-FR",
          exportPath: "/strings.xml",
          entries: [
            { key: "summer", text: "L'été" },
            { key: "escaped", text: String.raw`Aujourd\'hui` },
            { key: "items.one", text: "%d article" },
            { key: "items.other", text: "%d articles" },
          ],
        },
      ],
    );
    const review = diffOtaRelease({
      proposed: release,
      baseline: baselineOf(release),
      sourceLocale: "en-US",
      hasSelection: true,
    });
    expect(review.changes).toEqual([]);
  });

  it("treats the first release as all added and lists never-published exclusions", () => {
    const proposed = snapshot(
      "json",
      ["fr-FR"],
      ["/messages.json"],
      [
        {
          locale: "fr-FR",
          exportPath: "/messages.json",
          entries: [{ key: "greeting", text: "Bonjour" }],
          excluded: [{ key: "farewell", reason: "not_approved" }],
        },
      ],
    );
    const review = diffOtaRelease({
      proposed,
      baseline: null,
      sourceLocale: "en-US",
      hasSelection: true,
    });
    expect(review.baseline).toBeNull();
    expect(review.blockers).toEqual([]);
    expect(review.totals).toEqual({
      publishedFiles: 1,
      publishedEntries: 1,
      added: 1,
      updated: 0,
      removed: 0,
      lostApproval: 0,
      excludedNeverPublished: 1,
    });
    expect(review.exclusions).toEqual([
      expect.objectContaining({ key: "farewell", reason: "not_approved" }),
    ]);
    expect(review.previewId).toBe(otaSnapshotIdentity(proposed));
  });

  it("separates lost approval from live removals and never-published exclusions", () => {
    const live = snapshot(
      "json",
      ["fr-FR", "de-DE"],
      ["/messages.json", "/legacy.json"],
      [
        {
          locale: "fr-FR",
          exportPath: "/messages.json",
          entries: [
            { key: "greeting", text: "Bonjour" },
            { key: "cta", text: "Acheter" },
            { key: "gone", text: "Parti" },
            { key: "space", text: "Salut" },
          ],
        },
        { locale: "fr-FR", exportPath: "/legacy.json", entries: [{ key: "old", text: "Vieux" }] },
        {
          locale: "de-DE",
          exportPath: "/messages.json",
          entries: [{ key: "greeting", text: "Hallo" }],
        },
        { locale: "de-DE", exportPath: "/legacy.json", entries: [] },
      ],
    );
    const proposed = snapshot(
      "json",
      ["fr-FR"],
      ["/messages.json"],
      [
        {
          locale: "fr-FR",
          exportPath: "/messages.json",
          entries: [
            { key: "greeting", text: "Bonjour !" },
            { key: "space", text: "Salut " },
            { key: "new", text: "Nouveau" },
          ],
          excluded: [
            { key: "cta", reason: "source_outdated" },
            { key: "draft", reason: "untranslated" },
          ],
        },
      ],
    );

    const review = diffOtaRelease({
      proposed,
      baseline: baselineOf(live),
      sourceLocale: "en-US",
      hasSelection: true,
    });

    const byKey = (locale: string, key: string) =>
      review.changes.find((change) => change.locale === locale && change.key === key);
    expect(byKey("fr-FR", "greeting")).toMatchObject({ change: "updated", before: "Bonjour" });
    // Whitespace is part of the copy.
    expect(byKey("fr-FR", "space")).toMatchObject({ change: "updated", after: "Salut " });
    expect(byKey("fr-FR", "new")).toMatchObject({ change: "added" });
    expect(byKey("fr-FR", "cta")).toMatchObject({
      change: "removed",
      removalReason: "lost_approval",
      exclusionReason: "source_outdated",
    });
    expect(byKey("fr-FR", "gone")).toMatchObject({
      change: "removed",
      removalReason: "key_removed",
    });
    expect(byKey("fr-FR", "old")).toMatchObject({ removalReason: "file_removed" });
    expect(byKey("de-DE", "greeting")).toMatchObject({ removalReason: "locale_removed" });
    expect(review.exclusions.map((exclusion) => exclusion.key)).toEqual(["draft"]);
    expect(review.totals).toMatchObject({
      added: 1,
      updated: 2,
      removed: 4,
      lostApproval: 1,
      excludedNeverPublished: 1,
    });
    expect(review.locales.find((locale) => locale.locale === "de-DE")).toMatchObject({
      removedFromRelease: true,
      removed: 1,
    });
    expect(review.files.find((file) => file.exportPath === "/legacy.json")).toMatchObject({
      sourcePath: null,
      removed: 1,
    });
  });

  it("flags locales a release would empty and blocks an entirely empty release", () => {
    const live = snapshot(
      "json",
      ["fr-FR", "de-DE"],
      ["/messages.json"],
      [
        { locale: "fr-FR", exportPath: "/messages.json", entries: [{ key: "a", text: "A" }] },
        { locale: "de-DE", exportPath: "/messages.json", entries: [{ key: "a", text: "A" }] },
      ],
    );
    const partlyEmpty = snapshot(
      "json",
      ["fr-FR", "de-DE"],
      ["/messages.json"],
      [
        { locale: "fr-FR", exportPath: "/messages.json", entries: [{ key: "a", text: "B" }] },
        {
          locale: "de-DE",
          exportPath: "/messages.json",
          excluded: [{ key: "a", reason: "not_approved" }],
        },
      ],
    );
    const review = diffOtaRelease({
      proposed: partlyEmpty,
      baseline: baselineOf(live),
      sourceLocale: "en-US",
      hasSelection: true,
    });
    expect(review.blockers).toEqual([]);
    expect(review.locales.find((locale) => locale.locale === "de-DE")).toMatchObject({
      empty: true,
      emptied: true,
    });
    expect(review.locales.find((locale) => locale.locale === "fr-FR")).toMatchObject({
      empty: false,
      emptied: false,
    });

    const allEmpty = snapshot(
      "json",
      ["fr-FR"],
      ["/messages.json"],
      [{ locale: "fr-FR", exportPath: "/messages.json" }],
    );
    expect(
      diffOtaRelease({ proposed: allEmpty, baseline: null, sourceLocale: null, hasSelection: true })
        .blockers,
    ).toEqual(["empty_release"]);
    expect(
      diffOtaRelease({
        proposed: allEmpty,
        baseline: null,
        sourceLocale: null,
        hasSelection: false,
      }).blockers,
    ).toEqual(["no_selection"]);
  });

  it("reports no changes when the live release already has the content", () => {
    const live = snapshot(
      "android_xml",
      ["fr-FR"],
      ["/messages.json"],
      [
        {
          locale: "fr-FR",
          exportPath: "/messages.json",
          entries: [{ key: "home.title", text: "Accueil" }],
        },
      ],
    );
    const review = diffOtaRelease({
      proposed: live,
      baseline: baselineOf(live),
      sourceLocale: "en-US",
      hasSelection: true,
    });
    expect(review.changes).toEqual([]);
    expect(review.blockers).toEqual(["no_changes"]);
  });

  it("matches Android resource names to keys when the format changes", () => {
    const live = snapshot(
      "android_xml",
      ["fr-FR"],
      ["/messages.json"],
      [
        {
          locale: "fr-FR",
          exportPath: "/messages.json",
          entries: [{ key: "home.title", text: "Accueil" }],
        },
      ],
    );
    const proposed = snapshot(
      "json",
      ["fr-FR"],
      ["/messages.json"],
      [
        {
          locale: "fr-FR",
          exportPath: "/messages.json",
          entries: [{ key: "home.title", text: "Accueil" }],
        },
      ],
    );
    const review = diffOtaRelease({
      proposed,
      baseline: baselineOf(live),
      sourceLocale: "en-US",
      hasSelection: true,
    });
    expect(review.changes).toEqual([]);
    // The format changed, so the bytes differ and the release is not a no-op.
    expect(review.blockers).toEqual([]);
  });
});

describe("diffOtaRelease regressions", () => {
  it("counts a locale as emptied when its live strings were only in a dropped file", () => {
    const live = snapshot(
      "json",
      ["fr-FR", "de-DE"],
      ["/a.json", "/b.json"],
      [
        { locale: "fr-FR", exportPath: "/a.json", entries: [{ key: "x", text: "X" }] },
        { locale: "fr-FR", exportPath: "/b.json" },
        { locale: "de-DE", exportPath: "/a.json" },
        { locale: "de-DE", exportPath: "/b.json", entries: [{ key: "y", text: "Y" }] },
      ],
    );
    const proposed = snapshot(
      "json",
      ["fr-FR", "de-DE"],
      ["/b.json"],
      [
        { locale: "fr-FR", exportPath: "/b.json" },
        { locale: "de-DE", exportPath: "/b.json", entries: [{ key: "y", text: "Y2" }] },
      ],
    );
    const review = diffOtaRelease({
      proposed,
      baseline: baselineOf(live),
      sourceLocale: "en-US",
      hasSelection: true,
    });
    expect(review.locales.find((locale) => locale.locale === "fr-FR")).toMatchObject({
      empty: true,
      emptied: true,
    });
    expect(review.locales.find((locale) => locale.locale === "de-DE")?.emptied).toBe(false);
  });

  it("compares keys that share an Android name on their own after leaving Android", () => {
    const live = snapshot(
      "android_xml",
      ["fr-FR"],
      ["/messages.json"],
      [
        {
          locale: "fr-FR",
          exportPath: "/messages.json",
          entries: [{ key: "home.title", text: "Accueil" }],
        },
      ],
    );
    const proposed = snapshot(
      "json",
      ["fr-FR"],
      ["/messages.json"],
      [
        {
          locale: "fr-FR",
          exportPath: "/messages.json",
          entries: [
            { key: "home.title", text: "Accueil" },
            { key: "home_title", text: "Titre" },
          ],
        },
      ],
    );
    const review = diffOtaRelease({
      proposed,
      baseline: baselineOf(live),
      sourceLocale: "en-US",
      hasSelection: true,
    });
    expect(review.changes).toEqual([
      expect.objectContaining({ key: "home_title", change: "added", after: "Titre" }),
    ]);
    expect(review.totals).toMatchObject({ added: 1, updated: 0, removed: 0 });
  });

  it("matches a live key exactly before its Android name, and keeps lost approval", () => {
    const live = snapshot(
      "android_xml",
      ["fr-FR"],
      ["/messages.json"],
      [
        {
          locale: "fr-FR",
          exportPath: "/messages.json",
          entries: [
            { key: "home_title", text: "Titre" },
            { key: "cta", text: "Acheter" },
          ],
        },
      ],
    );
    const proposed = snapshot(
      "json",
      ["fr-FR"],
      ["/messages.json"],
      [
        {
          locale: "fr-FR",
          exportPath: "/messages.json",
          entries: [
            { key: "home.title", text: "Accueil" },
            { key: "home_title", text: "Titre" },
          ],
          excluded: [{ key: "cta", reason: "not_approved" }],
        },
      ],
    );
    const review = diffOtaRelease({
      proposed,
      baseline: baselineOf(live),
      sourceLocale: "en-US",
      hasSelection: true,
    });
    expect(review.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "home.title", change: "added" }),
        expect.objectContaining({ key: "cta", change: "removed", removalReason: "lost_approval" }),
      ]),
    );
    expect(review.changes).toHaveLength(2);
  });
});

describe("otaContentIdentity", () => {
  it("ignores the timestamp and the order contents were written in", () => {
    const manifest = buildOtaManifestSnapshot({
      files: [{ id: "1", sourcePath: "a.json", exportPath: "/a.json" }],
      locales: ["fr-FR", "de-DE"],
      format: "json",
      timestamp: 1,
    });
    const first: OtaReleaseContents = { "fr-FR": { "a.json": "{}" }, "de-DE": { "a.json": "{}" } };
    const second: OtaReleaseContents = { "de-DE": { "a.json": "{}" }, "fr-FR": { "a.json": "{}" } };
    expect(otaContentIdentity({ ...manifest, timestamp: 2 } as typeof manifest, first)).toBe(
      otaContentIdentity(manifest, second),
    );
    expect(otaContentIdentity(manifest, { ...first, "fr-FR": { "a.json": '{"a":"b"}' } })).not.toBe(
      otaContentIdentity(manifest, first),
    );
    // The same release with German turned off, and the same locales in another order.
    const germanOff = { ...manifest, languages: ["fr-FR"] };
    expect(otaContentIdentity(germanOff, first, ["fr-FR", "de-DE"])).toBe(
      otaContentIdentity(manifest, first),
    );
    expect(otaContentIdentity({ ...manifest, languages: ["de-DE", "fr-FR"] }, first)).not.toBe(
      otaContentIdentity(manifest, first),
    );
  });
});
